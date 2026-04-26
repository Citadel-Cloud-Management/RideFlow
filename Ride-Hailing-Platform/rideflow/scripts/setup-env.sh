#!/bin/bash

##############################################################################
# RideFlow Environment Setup Script (Bash)
#
# This script automates the setup of environment variables for RideFlow:
# - Copies all .env.example files to .env
# - Generates secure random values for secrets
# - Sets default development values
# - Creates necessary directories
#
# Usage: ./scripts/setup-env.sh [--force]
#   --force: Overwrite existing .env files
##############################################################################

set -e  # Exit on error

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Script directory and project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Parse command line arguments
FORCE_OVERWRITE=false
if [[ "$1" == "--force" ]]; then
    FORCE_OVERWRITE=true
fi

echo -e "${BLUE}╔════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║        RideFlow Environment Setup Script (Bash)           ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════════╝${NC}"
echo ""

##############################################################################
# Helper Functions
##############################################################################

# Generate random alphanumeric string
generate_random_string() {
    local length=$1
    LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "$length" || \
    openssl rand -base64 "$((length * 2))" | tr -dc 'A-Za-z0-9' | head -c "$length"
}

# Generate random hex string
generate_random_hex() {
    local length=$1
    if command -v openssl &> /dev/null; then
        openssl rand -hex "$length"
    else
        LC_ALL=C tr -dc 'a-f0-9' < /dev/urandom | head -c "$((length * 2))"
    fi
}

# Generate secure password
generate_password() {
    local length=${1:-32}
    if command -v openssl &> /dev/null; then
        openssl rand -base64 "$length" | tr -d '\n'
    else
        LC_ALL=C tr -dc 'A-Za-z0-9!@#$%^&*()_+{}|:<>?=' < /dev/urandom | head -c "$length"
    fi
}

# Copy .env.example to .env with substitutions
copy_env_file() {
    local example_file=$1
    local env_file="${example_file%.example}"
    local relative_path="${example_file#$PROJECT_ROOT/}"

    if [[ -f "$env_file" ]] && [[ "$FORCE_OVERWRITE" == false ]]; then
        echo -e "${YELLOW}⚠ Skipping $relative_path (already exists)${NC}"
        return 0
    fi

    echo -e "${GREEN}✓ Creating ${relative_path%.example}${NC}"

    # Read the example file and perform substitutions
    local content
    content=$(cat "$example_file")

    # Replace placeholder values with generated secrets
    content="${content//your_jwt_secret_minimum_32_characters_here/$JWT_SECRET}"
    content="${content//your_refresh_secret_minimum_32_characters_here/$JWT_REFRESH_SECRET}"
    content="${content//your_jwt_secret_at_least_32_chars/$JWT_SECRET}"
    content="${content//your_refresh_secret_at_least_32_chars/$JWT_REFRESH_SECRET}"
    content="${content//your-jwt-secret/$JWT_SECRET}"
    content="${content//your_64_character_hex_string_32_bytes_here_____________/$PAYMENT_ENCRYPTION_KEY}"
    content="${content//your-64-character-hex-key-here/$PAYMENT_ENCRYPTION_KEY}"
    content="${content//your_secure_password_here/$DB_PASSWORD}"
    content="${content//your_secure_grafana_password/$GRAFANA_PASSWORD}"

    # Write to .env file
    echo "$content" > "$env_file"
}

##############################################################################
# Generate Secrets
##############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Step 1: Generating Secure Secrets${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

echo -e "${GREEN}→ Generating JWT secrets (64 characters each)...${NC}"
JWT_SECRET=$(generate_random_string 64)
JWT_REFRESH_SECRET=$(generate_random_string 64)

echo -e "${GREEN}→ Generating payment encryption key (64 hex characters)...${NC}"
PAYMENT_ENCRYPTION_KEY=$(generate_random_hex 32)

echo -e "${GREEN}→ Generating database passwords...${NC}"
DB_PASSWORD=$(generate_password 32)
GRAFANA_PASSWORD=$(generate_password 24)

echo -e "${GREEN}✓ All secrets generated successfully${NC}"
echo ""

##############################################################################
# Create Necessary Directories
##############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Step 2: Creating Necessary Directories${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

# Array of directories to create
directories=(
    "$PROJECT_ROOT/logs"
    "$PROJECT_ROOT/uploads"
    "$PROJECT_ROOT/temp"
    "$PROJECT_ROOT/.cache"
    "$PROJECT_ROOT/infrastructure/postgres/data"
    "$PROJECT_ROOT/infrastructure/mongo/data"
    "$PROJECT_ROOT/infrastructure/redis/data"
)

for dir in "${directories[@]}"; do
    if [[ ! -d "$dir" ]]; then
        mkdir -p "$dir"
        echo -e "${GREEN}✓ Created directory: ${dir#$PROJECT_ROOT/}${NC}"
    else
        echo -e "${YELLOW}⚠ Directory already exists: ${dir#$PROJECT_ROOT/}${NC}"
    fi
done

echo ""

##############################################################################
# Copy Environment Files
##############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Step 3: Setting Up Environment Files${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

# Find all .env.example files
env_example_files=$(find "$PROJECT_ROOT" -name ".env.example" -not -path "*/node_modules/*" -not -path "*/.git/*" -not -path "*/dist/*")

# Counter for created files
created_count=0
skipped_count=0

# Process each .env.example file
while IFS= read -r example_file; do
    if [[ -n "$example_file" ]]; then
        copy_env_file "$example_file"
        if [[ -f "${example_file%.example}" ]]; then
            ((created_count++))
        else
            ((skipped_count++))
        fi
    fi
done <<< "$env_example_files"

echo ""
echo -e "${GREEN}✓ Processed $((created_count + skipped_count)) environment files${NC}"
echo -e "${GREEN}  - Created: $created_count${NC}"
echo -e "${YELLOW}  - Skipped: $skipped_count${NC}"
echo ""

##############################################################################
# Save Secrets to File
##############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Step 4: Saving Generated Secrets${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

SECRETS_FILE="$PROJECT_ROOT/.secrets-$(date +%Y%m%d-%H%M%S).env"

cat > "$SECRETS_FILE" << EOF
# RideFlow Generated Secrets
# Generated on: $(date)
#
# IMPORTANT: Keep this file secure and do not commit to version control!
# Store these secrets in a secure password manager or vault.

# JWT Secrets
JWT_SECRET=$JWT_SECRET
JWT_REFRESH_SECRET=$JWT_REFRESH_SECRET

# Payment Encryption
PAYMENT_ENCRYPTION_KEY=$PAYMENT_ENCRYPTION_KEY

# Database Passwords
DB_PASSWORD=$DB_PASSWORD
GRAFANA_PASSWORD=$GRAFANA_PASSWORD

EOF

chmod 600 "$SECRETS_FILE"

echo -e "${GREEN}✓ Secrets saved to: ${SECRETS_FILE#$PROJECT_ROOT/}${NC}"
echo -e "${YELLOW}⚠ IMPORTANT: Store these secrets securely and delete this file!${NC}"
echo ""

##############################################################################
# Summary and Next Steps
##############################################################################

echo -e "${BLUE}╔════════════════════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║                     Setup Complete!                        ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${GREEN}✓ Environment files created successfully${NC}"
echo -e "${GREEN}✓ Secure secrets generated${NC}"
echo -e "${GREEN}✓ Directories created${NC}"
echo ""
echo -e "${YELLOW}Next Steps:${NC}"
echo -e "  1. Review and update external API keys in .env files"
echo -e "  2. Configure OAuth provider credentials"
echo -e "  3. Set up payment gateway keys (Stripe, Paystack, etc.)"
echo -e "  4. Configure third-party services (Twilio, SendGrid, etc.)"
echo -e "  5. Run: ${GREEN}npm run validate:env${NC} to validate configuration"
echo ""
echo -e "${YELLOW}Important Files to Configure:${NC}"
echo -e "  - ${BLUE}rideflow/.env${NC} (Main configuration)"
echo -e "  - ${BLUE}infrastructure/docker-compose/.env${NC} (Docker services)"
echo -e "  - ${BLUE}backend/services/*/env${NC} (Service-specific configs)"
echo ""
echo -e "${RED}Security Reminders:${NC}"
echo -e "  ⚠ Never commit .env files to version control"
echo -e "  ⚠ Store secrets in a secure vault (Azure Key Vault, AWS KMS, etc.)"
echo -e "  ⚠ Delete the .secrets-*.env file after storing the secrets"
echo -e "  ⚠ Rotate secrets regularly in production"
echo ""
echo -e "${GREEN}Setup script completed successfully!${NC}"
echo ""
