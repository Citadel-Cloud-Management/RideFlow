"""
RideFlow Application Secrets Rotation Lambda
AWS Secrets Manager Rotation Handler for Application Secrets

This Lambda handles rotation for application-level secrets such as:
- JWT secrets
- API keys
- Session secrets
- Webhook signing keys

The rotation maintains both old and new values during transition to support
zero-downtime rotation (applications should accept both during rotation period).

Addresses: CRITICAL Finding DATA-002
"""

import boto3
import json
import logging
import os
import secrets
import string
from datetime import datetime, timezone
from botocore.exceptions import ClientError

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
secrets_manager = boto3.client('secretsmanager')


def lambda_handler(event: dict, context) -> dict:
    """
    Main Lambda handler for application secrets rotation.

    Args:
        event: Secrets Manager rotation event
        context: Lambda context object

    Returns:
        dict: Empty dict on success
    """
    arn = event['SecretId']
    token = event['ClientRequestToken']
    step = event['Step']

    logger.info(f"Starting application secret rotation for {arn}")
    logger.info(f"Rotation step: {step}, Token: {token}")

    # Verify the secret exists and rotation is enabled
    metadata = secrets_manager.describe_secret(SecretId=arn)

    if not metadata.get('RotationEnabled'):
        logger.error(f"Secret {arn} is not enabled for rotation")
        raise ValueError(f"Secret {arn} is not enabled for rotation")

    versions = metadata.get('VersionIdsToStages', {})

    if token not in versions:
        logger.error(f"Secret version {token} has no stage for {arn}")
        raise ValueError(f"Secret version {token} has no stage for {arn}")

    if "AWSCURRENT" in versions[token]:
        logger.info(f"Secret version {token} already set as AWSCURRENT")
        return {}

    if "AWSPENDING" not in versions[token]:
        logger.error(f"Secret version {token} not set as AWSPENDING")
        raise ValueError(f"Secret version {token} not set as AWSPENDING")

    # Execute rotation step
    if step == "createSecret":
        create_secret(arn, token)
    elif step == "setSecret":
        set_secret(arn, token)
    elif step == "testSecret":
        test_secret(arn, token)
    elif step == "finishSecret":
        finish_secret(arn, token)
    else:
        raise ValueError(f"Invalid step parameter: {step}")

    logger.info(f"Completed rotation step {step} for {arn}")
    return {}


def generate_secure_secret(length: int, include_special: bool = True) -> str:
    """
    Generate a cryptographically secure random secret.

    Args:
        length: Length of the secret to generate
        include_special: Whether to include special characters

    Returns:
        str: Generated secret
    """
    alphabet = string.ascii_letters + string.digits
    if include_special:
        alphabet += "!@#$%^&*"

    return ''.join(secrets.choice(alphabet) for _ in range(length))


def create_secret(arn: str, token: str) -> None:
    """
    Create a new version of the application secrets.

    Generates new values for all secret keys while preserving structure.
    The old values are stored in a separate key for transition period.
    """
    logger.info(f"createSecret: Starting for {arn}")

    # Check if pending version exists
    try:
        secrets_manager.get_secret_value(
            SecretId=arn,
            VersionId=token,
            VersionStage="AWSPENDING"
        )
        logger.info(f"createSecret: Pending version already exists")
        return
    except secrets_manager.exceptions.ResourceNotFoundException:
        pass

    # Get current secret
    current_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionStage="AWSCURRENT"
    )
    current_dict = json.loads(current_secret['SecretString'])

    # Generate new secrets with appropriate lengths and configurations
    secret_configs = {
        'jwt_secret': {'length': 64, 'special': True},
        'jwt_refresh_secret': {'length': 64, 'special': True},
        'api_key': {'length': 32, 'special': False},
        'encryption_key': {'length': 32, 'special': False},
        'session_secret': {'length': 48, 'special': True},
        'webhook_signing_key': {'length': 32, 'special': False},
        'internal_service_secret': {'length': 48, 'special': True},
    }

    new_dict = {}
    previous_dict = {}

    for key, value in current_dict.items():
        # Skip metadata keys
        if key.startswith('_'):
            new_dict[key] = value
            continue

        # Store previous value for graceful transition
        previous_dict[key] = value

        # Generate new value based on config or default
        config = secret_configs.get(key, {'length': 32, 'special': False})
        new_dict[key] = generate_secure_secret(
            length=config['length'],
            include_special=config['special']
        )

    # Store previous secrets for transition period
    new_dict['_previous'] = previous_dict
    new_dict['_rotated_at'] = datetime.now(timezone.utc).isoformat()
    new_dict['_rotation_version'] = token

    # Store new version
    secrets_manager.put_secret_value(
        SecretId=arn,
        ClientRequestToken=token,
        SecretString=json.dumps(new_dict),
        VersionStages=['AWSPENDING']
    )

    logger.info(f"createSecret: Successfully created new version for {arn}")


def set_secret(arn: str, token: str) -> None:
    """
    Set the new secret (no external action needed for app secrets).

    For application secrets, there's no external system to update.
    The application handles the transition by accepting both old and new.
    """
    logger.info(f"setSecret: No external action needed for application secrets")
    # For app secrets, no external system needs updating
    # The application should be designed to check both current and previous values
    pass


def test_secret(arn: str, token: str) -> None:
    """
    Test the new secret by validating its format and structure.

    For application secrets, we validate:
    - Required keys are present
    - Values meet minimum length requirements
    - Values are properly formatted
    """
    logger.info(f"testSecret: Starting validation for {arn}")

    # Get pending secret
    pending_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionId=token,
        VersionStage="AWSPENDING"
    )
    pending_dict = json.loads(pending_secret['SecretString'])

    # Validation rules
    validations = {
        'jwt_secret': {'min_length': 32, 'required': True},
        'api_key': {'min_length': 16, 'required': True},
        'encryption_key': {'min_length': 32, 'required': True},
        'session_secret': {'min_length': 32, 'required': False},
        'webhook_signing_key': {'min_length': 16, 'required': False},
    }

    errors = []

    for key, rules in validations.items():
        if key not in pending_dict:
            if rules['required']:
                errors.append(f"Required key '{key}' is missing")
            continue

        value = pending_dict[key]
        if len(value) < rules['min_length']:
            errors.append(f"Key '{key}' is too short (min: {rules['min_length']})")

    # Verify previous values are stored
    if '_previous' not in pending_dict:
        errors.append("Previous values not stored for graceful transition")

    if errors:
        error_msg = "; ".join(errors)
        logger.error(f"testSecret: Validation failed: {error_msg}")
        raise ValueError(f"Secret validation failed: {error_msg}")

    logger.info(f"testSecret: Successfully validated new secrets for {arn}")


def finish_secret(arn: str, token: str) -> None:
    """
    Finalize rotation by promoting pending to current.
    """
    logger.info(f"finishSecret: Starting for {arn}")

    metadata = secrets_manager.describe_secret(SecretId=arn)

    current_version = None
    for version, stages in metadata.get('VersionIdsToStages', {}).items():
        if "AWSCURRENT" in stages:
            if version == token:
                logger.info(f"finishSecret: Version {token} already AWSCURRENT")
                return
            current_version = version
            break

    secrets_manager.update_secret_version_stage(
        SecretId=arn,
        VersionStage="AWSCURRENT",
        MoveToVersionId=token,
        RemoveFromVersionId=current_version
    )

    logger.info(f"finishSecret: Promoted version {token} to AWSCURRENT")
