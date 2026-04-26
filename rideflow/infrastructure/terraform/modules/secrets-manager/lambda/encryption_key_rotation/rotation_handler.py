"""
RideFlow Encryption Key Rotation Lambda
AWS Secrets Manager Rotation Handler for Data Encryption Keys

This Lambda handles rotation of encryption keys used for:
- Payment data encryption (PCI DSS compliance)
- Personal data encryption (GDPR compliance)
- Token encryption

Key rotation maintains both current and previous keys to allow
decryption of data encrypted with previous key during transition.

Addresses: CRITICAL Finding DATA-002
"""

import boto3
import json
import logging
import os
import secrets
import base64
from datetime import datetime, timezone
from botocore.exceptions import ClientError

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
secrets_manager = boto3.client('secretsmanager')


def lambda_handler(event: dict, context) -> dict:
    """
    Main Lambda handler for encryption key rotation.
    """
    arn = event['SecretId']
    token = event['ClientRequestToken']
    step = event['Step']

    logger.info(f"Starting encryption key rotation for {arn}")
    logger.info(f"Step: {step}, Token: {token}")

    metadata = secrets_manager.describe_secret(SecretId=arn)

    if not metadata.get('RotationEnabled'):
        raise ValueError(f"Secret {arn} is not enabled for rotation")

    versions = metadata.get('VersionIdsToStages', {})

    if token not in versions:
        raise ValueError(f"Secret version {token} has no stage for {arn}")

    if "AWSCURRENT" in versions[token]:
        logger.info(f"Version {token} already AWSCURRENT")
        return {}

    if "AWSPENDING" not in versions[token]:
        raise ValueError(f"Version {token} not set as AWSPENDING")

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


def generate_encryption_key(length: int = 32) -> str:
    """
    Generate a cryptographically secure encryption key.

    Args:
        length: Key length in bytes (32 = 256-bit for AES-256)

    Returns:
        str: Hex-encoded encryption key
    """
    key_bytes = secrets.token_bytes(length)
    return key_bytes.hex()


def generate_encryption_key_base64(length: int = 32) -> str:
    """
    Generate a base64-encoded encryption key.

    Args:
        length: Key length in bytes

    Returns:
        str: Base64-encoded encryption key
    """
    key_bytes = secrets.token_bytes(length)
    return base64.b64encode(key_bytes).decode('utf-8')


def create_secret(arn: str, token: str) -> None:
    """
    Create new encryption keys with key versioning.

    Maintains history of previous keys for decryption of old data.
    """
    logger.info(f"createSecret: Generating new encryption keys for {arn}")

    # Check if pending exists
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

    # Get current secret
    current_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionStage="AWSCURRENT"
    )
    current_dict = json.loads(current_secret['SecretString'])

    # Key length from environment or default
    key_length = int(os.environ.get('KEY_LENGTH', '32'))

    # Build new secret with key versioning
    new_dict = {}

    # Track key versions for graceful migration
    key_versions = current_dict.get('_key_versions', [])
    current_key_version = current_dict.get('_current_version', 0)
    new_key_version = current_key_version + 1

    # Store current keys as previous version
    previous_keys = {}
    encryption_keys_to_rotate = [
        'encryption_key',
        'payment_encryption_key',
        'pii_encryption_key',
        'token_encryption_key',
    ]

    for key in encryption_keys_to_rotate:
        if key in current_dict:
            # Save current key to previous
            previous_keys[f"{key}_v{current_key_version}"] = current_dict[key]
            # Generate new key
            new_dict[key] = generate_encryption_key(key_length)
        else:
            # Generate if doesn't exist
            new_dict[key] = generate_encryption_key(key_length)

    # Copy non-rotation keys
    for key, value in current_dict.items():
        if key.startswith('_'):
            continue
        if key not in encryption_keys_to_rotate:
            new_dict[key] = value

    # Update key version history
    # Keep last 3 versions for decryption compatibility
    key_version_entry = {
        'version': current_key_version,
        'rotated_at': datetime.now(timezone.utc).isoformat(),
        'keys': previous_keys
    }
    key_versions.append(key_version_entry)
    key_versions = key_versions[-3:]  # Keep only last 3

    # Set metadata
    new_dict['_current_version'] = new_key_version
    new_dict['_key_versions'] = key_versions
    new_dict['_previous_keys'] = previous_keys
    new_dict['_rotated_at'] = datetime.now(timezone.utc).isoformat()
    new_dict['_rotation_id'] = token

    # Store new version
    secrets_manager.put_secret_value(
        SecretId=arn,
        ClientRequestToken=token,
        SecretString=json.dumps(new_dict),
        VersionStages=['AWSPENDING']
    )

    logger.info(f"createSecret: Created new key version {new_key_version}")


def set_secret(arn: str, token: str) -> None:
    """
    Set secret step - no external action for encryption keys.

    Applications should be designed to:
    1. Encrypt new data with current key
    2. Try current key for decryption, fallback to previous keys
    """
    logger.info("setSecret: No external action for encryption keys")
    pass


def test_secret(arn: str, token: str) -> None:
    """
    Validate the new encryption keys.

    Checks:
    - Key length is correct (256-bit for AES-256)
    - Keys are valid hex strings
    - Previous keys are preserved
    """
    logger.info(f"testSecret: Validating encryption keys for {arn}")

    pending_secret = secrets_manager.get_secret_value(
        SecretId=arn,
        VersionId=token,
        VersionStage="AWSPENDING"
    )
    pending_dict = json.loads(pending_secret['SecretString'])

    key_length = int(os.environ.get('KEY_LENGTH', '32'))
    expected_hex_length = key_length * 2  # Hex encoding doubles length

    encryption_keys = [
        'encryption_key',
        'payment_encryption_key',
        'pii_encryption_key',
        'token_encryption_key',
    ]

    errors = []

    for key in encryption_keys:
        if key in pending_dict:
            value = pending_dict[key]

            # Validate hex format
            try:
                bytes.fromhex(value)
            except ValueError:
                errors.append(f"{key} is not valid hex")
                continue

            # Validate length
            if len(value) != expected_hex_length:
                errors.append(f"{key} has incorrect length: {len(value)} (expected {expected_hex_length})")

    # Verify previous keys are preserved
    if '_previous_keys' not in pending_dict:
        errors.append("Previous keys not preserved for decryption compatibility")

    # Verify version tracking
    if '_current_version' not in pending_dict:
        errors.append("Key version tracking missing")

    if errors:
        error_msg = "; ".join(errors)
        logger.error(f"testSecret: Validation failed: {error_msg}")
        raise ValueError(f"Key validation failed: {error_msg}")

    logger.info("testSecret: All encryption keys validated successfully")


def finish_secret(arn: str, token: str) -> None:
    """
    Finalize rotation by promoting pending to current.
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

    logger.info(f"finishSecret: Successfully promoted {token} to AWSCURRENT")
