"""
RideFlow Database Credentials Rotation Lambda
AWS Secrets Manager Rotation Handler for RDS PostgreSQL/Aurora

This Lambda function handles the 4-step rotation process:
1. createSecret - Generate new credentials
2. setSecret - Apply new credentials to the database
3. testSecret - Verify the new credentials work
4. finishSecret - Clean up and set as current

Addresses: CRITICAL Finding DATA-002
"""

import boto3
import json
import logging
import os
import psycopg2
from botocore.exceptions import ClientError

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
secrets_manager = boto3.client('secretsmanager')


def lambda_handler(event: dict, context) -> dict:
    """
    Main Lambda handler for Secrets Manager rotation.

    Args:
        event: Secrets Manager rotation event containing:
            - SecretId: The secret ARN or name
            - ClientRequestToken: Unique identifier for the rotation request
            - Step: The rotation step (createSecret, setSecret, testSecret, finishSecret)
        context: Lambda context object

    Returns:
        dict: Empty dict on success, raises exception on failure
    """
    arn = event['SecretId']
    token = event['ClientRequestToken']
    step = event['Step']

    logger.info(f"Starting secret rotation for {arn}")
    logger.info(f"Rotation step: {step}, Token: {token}")

    # Verify the secret version exists and is properly staged
    metadata = secrets_manager.describe_secret(SecretId=arn)

    if not metadata.get('RotationEnabled'):
        logger.error(f"Secret {arn} is not enabled for rotation")
        raise ValueError(f"Secret {arn} is not enabled for rotation")

    versions = metadata.get('VersionIdsToStages', {})

    if token not in versions:
        logger.error(f"Secret version {token} has no stage for rotation of secret {arn}")
        raise ValueError(f"Secret version {token} has no stage for rotation of secret {arn}")

    if "AWSCURRENT" in versions[token]:
        logger.info(f"Secret version {token} already set as AWSCURRENT for secret {arn}")
        return {}

    if "AWSPENDING" not in versions[token]:
        logger.error(f"Secret version {token} not set as AWSPENDING for rotation of secret {arn}")
        raise ValueError(f"Secret version {token} not set as AWSPENDING for rotation of secret {arn}")

    # Execute the appropriate rotation step
    if step == "createSecret":
        create_secret(arn, token)
    elif step == "setSecret":
        set_secret(arn, token)
    elif step == "testSecret":
        test_secret(arn, token)
    elif step == "finishSecret":
        finish_secret(arn, token)
    else:
        logger.error(f"Unknown rotation step: {step}")
        raise ValueError(f"Invalid step parameter: {step}")

    logger.info(f"Successfully completed rotation step {step} for {arn}")
    return {}


def create_secret(arn: str, token: str) -> None:
    """
    Create a new version of the secret with new credentials.

    This step generates new database credentials but does not apply them yet.
    """
    logger.info(f"createSecret: Starting for {arn}")

    # Check if the secret version already exists
    try:
        secrets_manager.get_secret_value(
            SecretId=arn,
            VersionId=token,
            VersionStage="AWSPENDING"
        )
        logger.info(f"createSecret: Successfully retrieved secret for {arn}, version {token}")
        return
    except secrets_manager.exceptions.ResourceNotFoundException:
        pass  # Expected, we need to create it

    # Get the current secret value
    current_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionStage="AWSCURRENT"
    )
    current_dict = json.loads(current_secret['SecretString'])

    # Generate a new password
    exclude_characters = os.environ.get('EXCLUDE_CHARACTERS', '/@"\'\\')
    password_response = secrets_manager.get_random_password(
        PasswordLength=32,
        ExcludeCharacters=exclude_characters,
        ExcludePunctuation=False,
        RequireEachIncludedType=True
    )

    # Create the new secret with updated password
    new_secret_dict = current_dict.copy()
    new_secret_dict['password'] = password_response['RandomPassword']

    # Store the new version
    secrets_manager.put_secret_value(
        SecretId=arn,
        ClientRequestToken=token,
        SecretString=json.dumps(new_secret_dict),
        VersionStages=['AWSPENDING']
    )

    logger.info(f"createSecret: Successfully created new secret version for {arn}")


def set_secret(arn: str, token: str) -> None:
    """
    Apply the new credentials to the database.

    This step connects to the database and changes the password.
    """
    logger.info(f"setSecret: Starting for {arn}")

    # Get the pending secret
    pending_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionId=token,
        VersionStage="AWSPENDING"
    )
    pending_dict = json.loads(pending_secret['SecretString'])

    # Get the current (working) credentials
    current_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionStage="AWSCURRENT"
    )
    current_dict = json.loads(current_secret['SecretString'])

    # Connect to database using current credentials and update password
    conn = None
    try:
        conn = psycopg2.connect(
            host=current_dict['host'].split(':')[0],  # Remove port if included in host
            port=current_dict.get('port', 5432),
            user=current_dict['username'],
            password=current_dict['password'],
            database=current_dict.get('database', 'postgres'),
            connect_timeout=5
        )
        conn.autocommit = True

        with conn.cursor() as cursor:
            # Use ALTER USER to change the password
            # Use quote_literal equivalent to safely escape the password
            escaped_password = pending_dict['password'].replace("'", "''")
            cursor.execute(
                f"ALTER USER {current_dict['username']} WITH PASSWORD '{escaped_password}'"
            )

        logger.info(f"setSecret: Successfully updated password for user {current_dict['username']}")

    except Exception as e:
        logger.error(f"setSecret: Failed to update database password: {e}")
        raise
    finally:
        if conn:
            conn.close()


def test_secret(arn: str, token: str) -> None:
    """
    Test the new credentials by connecting to the database.

    This step verifies that the new password works.
    """
    logger.info(f"testSecret: Starting for {arn}")

    # Get the pending secret
    pending_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionId=token,
        VersionStage="AWSPENDING"
    )
    pending_dict = json.loads(pending_secret['SecretString'])

    # Try to connect with the new credentials
    conn = None
    try:
        conn = psycopg2.connect(
            host=pending_dict['host'].split(':')[0],
            port=pending_dict.get('port', 5432),
            user=pending_dict['username'],
            password=pending_dict['password'],
            database=pending_dict.get('database', 'postgres'),
            connect_timeout=5
        )

        with conn.cursor() as cursor:
            cursor.execute("SELECT 1")
            result = cursor.fetchone()

        if result and result[0] == 1:
            logger.info(f"testSecret: Successfully verified new credentials for {arn}")
        else:
            raise Exception("Database query did not return expected result")

    except Exception as e:
        logger.error(f"testSecret: Failed to connect with new credentials: {e}")
        raise
    finally:
        if conn:
            conn.close()


def finish_secret(arn: str, token: str) -> None:
    """
    Finalize the rotation by setting the new version as AWSCURRENT.

    This step updates the version staging labels.
    """
    logger.info(f"finishSecret: Starting for {arn}")

    # Get the secret metadata
    metadata = secrets_manager.describe_secret(SecretId=arn)

    # Find the current version
    current_version = None
    for version, stages in metadata.get('VersionIdsToStages', {}).items():
        if "AWSCURRENT" in stages:
            if version == token:
                logger.info(f"finishSecret: Version {token} is already AWSCURRENT")
                return
            current_version = version
            break

    # Move the AWSCURRENT label to the new version
    secrets_manager.update_secret_version_stage(
        SecretId=arn,
        VersionStage="AWSCURRENT",
        MoveToVersionId=token,
        RemoveFromVersionId=current_version
    )

    logger.info(f"finishSecret: Successfully set {token} as AWSCURRENT for {arn}")
