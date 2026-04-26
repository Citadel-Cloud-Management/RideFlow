"""
RideFlow Service Credentials Rotation Lambda
AWS Secrets Manager Rotation Handler for Microservice API Credentials

This Lambda handles rotation of service-to-service authentication credentials:
- Internal API keys for microservice communication
- Service authentication tokens

Maintains both current and previous credentials during rotation to allow
zero-downtime service credential rotation.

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
    Main Lambda handler for service credentials rotation.
    """
    arn = event['SecretId']
    token = event['ClientRequestToken']
    step = event['Step']

    logger.info(f"Starting service credentials rotation for {arn}")
    logger.info(f"Step: {step}, Token: {token}")

    metadata = secrets_manager.describe_secret(SecretId=arn)

    if not metadata.get('RotationEnabled'):
        raise ValueError(f"Secret {arn} is not enabled for rotation")

    versions = metadata.get('VersionIdsToStages', {})

    if token not in versions:
        raise ValueError(f"Secret version {token} has no stage")

    if "AWSCURRENT" in versions[token]:
        logger.info(f"Version {token} already AWSCURRENT")
        return {}

    if "AWSPENDING" not in versions[token]:
        raise ValueError(f"Version {token} not AWSPENDING")

    if step == "createSecret":
        create_secret(arn, token)
    elif step == "setSecret":
        set_secret(arn, token)
    elif step == "testSecret":
        test_secret(arn, token)
    elif step == "finishSecret":
        finish_secret(arn, token)
    else:
        raise ValueError(f"Invalid step: {step}")

    return {}


def generate_api_key(length: int = 32) -> str:
    """
    Generate a secure API key.

    Args:
        length: Key length (default 32 characters)

    Returns:
        str: URL-safe API key
    """
    alphabet = string.ascii_letters + string.digits
    return ''.join(secrets.choice(alphabet) for _ in range(length))


def generate_service_token(service_id: str) -> str:
    """
    Generate a service token with embedded metadata.

    Format: rf_svc_{service_id}_{random}

    Args:
        service_id: Service identifier

    Returns:
        str: Service token
    """
    random_part = secrets.token_urlsafe(24)
    return f"rf_svc_{service_id}_{random_part}"


def create_secret(arn: str, token: str) -> None:
    """
    Create new service credentials with graceful transition support.
    """
    logger.info(f"createSecret: Generating new credentials for {arn}")

    try:
        secrets_manager.get_secret_value(
            SecretId=arn,
            VersionId=token,
            VersionStage="AWSPENDING"
        )
        logger.info("createSecret: Pending version exists")
        return
    except secrets_manager.exceptions.ResourceNotFoundException:
        pass

    current_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionStage="AWSCURRENT"
    )
    current_dict = json.loads(current_secret['SecretString'])

    # Extract service ID
    service_id = current_dict.get('service_id', 'unknown')

    # Create new credentials
    new_dict = {
        'service_id': service_id,
        'api_key': generate_api_key(32),
        'service_token': generate_service_token(service_id),
        '_previous_api_key': current_dict.get('api_key'),
        '_previous_service_token': current_dict.get('service_token'),
        '_rotated_at': datetime.now(timezone.utc).isoformat(),
        '_rotation_id': token,
        '_valid_api_keys': [
            generate_api_key(32),  # New key
            current_dict.get('api_key'),  # Previous key
        ]
    }

    # Copy any additional fields
    for key, value in current_dict.items():
        if key not in new_dict and not key.startswith('_'):
            new_dict[key] = value

    secrets_manager.put_secret_value(
        SecretId=arn,
        ClientRequestToken=token,
        SecretString=json.dumps(new_dict),
        VersionStages=['AWSPENDING']
    )

    logger.info(f"createSecret: Created new credentials for service {service_id}")


def set_secret(arn: str, token: str) -> None:
    """
    Set secret step.

    For service credentials, no external system update is needed.
    Services should be designed to accept both current and previous credentials.
    """
    logger.info("setSecret: No external action for service credentials")
    # Services should validate against _valid_api_keys list
    pass


def test_secret(arn: str, token: str) -> None:
    """
    Validate the new service credentials.
    """
    logger.info(f"testSecret: Validating credentials for {arn}")

    pending_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionId=token,
        VersionStage="AWSPENDING"
    )
    pending_dict = json.loads(pending_secret['SecretString'])

    errors = []

    # Required fields
    required_fields = ['service_id', 'api_key', 'service_token']
    for field in required_fields:
        if field not in pending_dict:
            errors.append(f"Missing required field: {field}")

    # Validate API key format
    if 'api_key' in pending_dict:
        api_key = pending_dict['api_key']
        if len(api_key) < 16:
            errors.append(f"API key too short: {len(api_key)}")
        if not api_key.isalnum():
            errors.append("API key contains invalid characters")

    # Validate service token format
    if 'service_token' in pending_dict:
        token_value = pending_dict['service_token']
        if not token_value.startswith('rf_svc_'):
            errors.append("Invalid service token format")

    # Verify previous credentials are stored
    if '_previous_api_key' not in pending_dict:
        errors.append("Previous API key not stored for transition")

    if errors:
        error_msg = "; ".join(errors)
        logger.error(f"testSecret: Validation failed: {error_msg}")
        raise ValueError(f"Credential validation failed: {error_msg}")

    logger.info("testSecret: All credentials validated successfully")


def finish_secret(arn: str, token: str) -> None:
    """
    Finalize rotation.
    """
    logger.info(f"finishSecret: Promoting version {token}")

    metadata = secrets_manager.describe_secret(SecretId=arn)

    current_version = None
    for version, stages in metadata.get('VersionIdsToStages', {}).items():
        if "AWSCURRENT" in stages:
            if version == token:
                logger.info("finishSecret: Already current")
                return
            current_version = version
            break

    secrets_manager.update_secret_version_stage(
        SecretId=arn,
        VersionStage="AWSCURRENT",
        MoveToVersionId=token,
        RemoveFromVersionId=current_version
    )

    logger.info(f"finishSecret: Promoted {token} to AWSCURRENT")
