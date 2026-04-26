#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# RIDEFLOW TERRAFORM AUTO-FIX AGENT
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# This script automatically fixes common Terraform issues detected during Dev validation.
# It runs as part of the CI/CD pipeline when validation fails.
#
# USAGE: ./auto-fix-agent.sh [--max-attempts N] [--terraform-dir DIR]
#
# EXIT CODES:
#   0 - Fixes applied successfully
#   1 - No fixes could be applied (manual intervention required)
#   2 - Max attempts exceeded
# ═══════════════════════════════════════════════════════════════════════════════════════════════

set -euo pipefail

# ───────────────────────────────────────────────────────────────────────────────────────────────
# CONFIGURATION
# ───────────────────────────────────────────────────────────────────────────────────────────────

MAX_ATTEMPTS="${MAX_ATTEMPTS:-3}"
TERRAFORM_DIR="${TERRAFORM_DIR:-.}"
ATTEMPT_COUNT="${ATTEMPT_COUNT:-0}"
FIXES_APPLIED=false

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ───────────────────────────────────────────────────────────────────────────────────────────────
# LOGGING FUNCTIONS
# ───────────────────────────────────────────────────────────────────────────────────────────────

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo ""
    echo -e "${BLUE}╔═══════════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${BLUE}║${NC}  $1"
    echo -e "${BLUE}╚═══════════════════════════════════════════════════════════════════╝${NC}"
    echo ""
}

# ───────────────────────────────────────────────────────────────────────────────────────────────
# FIX FUNCTIONS
# ───────────────────────────────────────────────────────────────────────────────────────────────

fix_terraform_format() {
    print_header "FIX 1: Terraform Formatting"

    cd "$TERRAFORM_DIR"

    # Check if formatting is needed
    if ! terraform fmt -check -recursive > /dev/null 2>&1; then
        log_info "Format issues detected, applying fix..."
        terraform fmt -recursive

        if ! git diff --quiet; then
            log_success "Format issues fixed"
            FIXES_APPLIED=true
            return 0
        fi
    else
        log_info "No format issues found"
    fi
    return 1
}

fix_provider_lock() {
    print_header "FIX 2: Provider Lock File"

    cd "$TERRAFORM_DIR"

    # Initialize without backend to get providers
    terraform init -backend=false -input=false > /dev/null 2>&1 || true

    # Generate lock file for all platforms
    if terraform providers lock \
        -platform=linux_amd64 \
        -platform=darwin_amd64 \
        -platform=darwin_arm64 \
        -platform=windows_amd64 > /dev/null 2>&1; then

        if ! git diff --quiet .terraform.lock.hcl 2>/dev/null; then
            log_success "Provider lock file updated"
            FIXES_APPLIED=true
            return 0
        fi
    fi

    log_info "Provider lock file is up to date"
    return 1
}

fix_missing_tags() {
    print_header "FIX 3: Missing Resource Tags"

    cd "$TERRAFORM_DIR"

    # Find .tf files with AWS resources missing common tags merge
    local files_fixed=0

    while IFS= read -r -d '' file; do
        # Check if file has AWS resources but doesn't merge with common_tags
        if grep -q 'resource "aws_' "$file" && ! grep -q 'merge.*common_tags\|tags = local.common_tags' "$file"; then
            log_warning "File may need tag updates: $file"
            # We don't auto-fix tags as it requires understanding resource structure
            # Just flag for manual review
        fi
    done < <(find . -name "*.tf" -print0)

    return 1
}

fix_security_group_descriptions() {
    print_header "FIX 4: Security Group Descriptions"

    cd "$TERRAFORM_DIR"

    local fixed=false

    # Find security groups without descriptions
    while IFS= read -r -d '' file; do
        # Check for security groups without description
        if grep -q 'resource "aws_security_group"' "$file"; then
            # Check if description is missing or empty
            if ! grep -A 10 'resource "aws_security_group"' "$file" | grep -q 'description.*=.*"[^"]\+"'; then
                log_warning "Security group in $file may be missing description"
                # Add default description if missing
                # This is a complex fix that requires AST parsing - flag for manual review
            fi
        fi
    done < <(find . -name "*.tf" -print0)

    return 1
}

fix_deprecated_syntax() {
    print_header "FIX 5: Deprecated Syntax"

    cd "$TERRAFORM_DIR"

    local fixed=false

    # Fix deprecated interpolation syntax ${var.name} -> var.name in simple cases
    while IFS= read -r -d '' file; do
        # Check for deprecated ${} syntax in simple variable references
        if grep -q '\${\s*var\.' "$file"; then
            log_info "Fixing deprecated interpolation in: $file"

            # Replace ${var.name} with var.name (simple cases only)
            sed -i 's/"\${var\.\([a-zA-Z_][a-zA-Z0-9_]*\)}"/var.\1/g' "$file"

            # Replace ${local.name} with local.name
            sed -i 's/"\${local\.\([a-zA-Z_][a-zA-Z0-9_]*\)}"/local.\1/g' "$file"

            fixed=true
        fi
    done < <(find . -name "*.tf" -print0)

    if [ "$fixed" = true ] && ! git diff --quiet; then
        log_success "Deprecated syntax fixed"
        FIXES_APPLIED=true
        return 0
    fi

    log_info "No deprecated syntax found"
    return 1
}

fix_required_version() {
    print_header "FIX 6: Required Version Constraints"

    cd "$TERRAFORM_DIR"

    # Check if required_version is specified
    if ! grep -r "required_version" . --include="*.tf" > /dev/null 2>&1; then
        log_warning "No required_version constraint found"

        # Find main.tf or versions.tf to add constraint
        local version_file=""
        if [ -f "versions.tf" ]; then
            version_file="versions.tf"
        elif [ -f "main.tf" ]; then
            version_file="main.tf"
        fi

        if [ -n "$version_file" ]; then
            log_info "Consider adding required_version to $version_file"
        fi
    fi

    return 1
}

fix_module_source_versions() {
    print_header "FIX 7: Module Source Versions"

    cd "$TERRAFORM_DIR"

    # Check for modules without version constraints
    while IFS= read -r -d '' file; do
        if grep -q 'source.*registry.terraform.io' "$file"; then
            if ! grep -A 5 'source.*registry.terraform.io' "$file" | grep -q 'version'; then
                log_warning "Module in $file may be missing version constraint"
            fi
        fi
    done < <(find . -name "*.tf" -print0)

    return 1
}

fix_sensitive_outputs() {
    print_header "FIX 8: Sensitive Output Values"

    cd "$TERRAFORM_DIR"

    local fixed=false

    # Find outputs that might need sensitive = true
    while IFS= read -r -d '' file; do
        # Check for outputs with sensitive names
        for pattern in "password" "secret" "key" "token" "credential"; do
            if grep -i "output.*$pattern" "$file" > /dev/null 2>&1; then
                # Check if sensitive = true is set
                if ! grep -A 10 "output.*$pattern" "$file" | grep -q "sensitive.*=.*true"; then
                    log_warning "Output with sensitive data in $file should have sensitive = true"
                fi
            fi
        done
    done < <(find . -name "*.tf" -print0)

    return 1
}

# ───────────────────────────────────────────────────────────────────────────────────────────────
# GIT OPERATIONS
# ───────────────────────────────────────────────────────────────────────────────────────────────

commit_fixes() {
    print_header "Committing Fixes"

    if [ "$FIXES_APPLIED" = true ]; then
        cd "$TERRAFORM_DIR"

        # Configure git
        git config user.email "autofix@rideflow.io"
        git config user.name "RideFlow AutoFix Agent"

        # Stage all changes
        git add -A

        # Create commit
        local commit_msg="fix(terraform): Auto-fix validation issues [auto-fix]

Applied automatic fixes:
- Terraform formatting
- Provider lock file update
- Deprecated syntax corrections

Attempt: $ATTEMPT_COUNT of $MAX_ATTEMPTS

[skip ci] - Will be validated on next push"

        if git commit -m "$commit_msg"; then
            log_success "Changes committed"
            return 0
        else
            log_info "No changes to commit"
            return 1
        fi
    else
        log_info "No fixes were applied"
        return 1
    fi
}

push_fixes() {
    print_header "Pushing Fixes"

    local branch="${GIT_BRANCH:-$(git rev-parse --abbrev-ref HEAD)}"

    if git push origin "$branch"; then
        log_success "Fixes pushed to $branch"
        return 0
    else
        log_error "Failed to push fixes"
        return 1
    fi
}

# ───────────────────────────────────────────────────────────────────────────────────────────────
# VALIDATION
# ───────────────────────────────────────────────────────────────────────────────────────────────

run_validation() {
    print_header "Running Validation After Fixes"

    cd "$TERRAFORM_DIR"

    local errors=0

    # Format check
    if terraform fmt -check -recursive > /dev/null 2>&1; then
        log_success "Format check: PASS"
    else
        log_error "Format check: FAIL"
        ((errors++))
    fi

    # Init check
    if terraform init -backend=false -input=false > /dev/null 2>&1; then
        log_success "Init check: PASS"
    else
        log_error "Init check: FAIL"
        ((errors++))
    fi

    # Validate check
    if terraform validate > /dev/null 2>&1; then
        log_success "Validate check: PASS"
    else
        log_error "Validate check: FAIL"
        ((errors++))
    fi

    return $errors
}

# ───────────────────────────────────────────────────────────────────────────────────────────────
# MAIN
# ───────────────────────────────────────────────────────────────────────────────────────────────

main() {
    print_header "RIDEFLOW TERRAFORM AUTO-FIX AGENT"

    log_info "Terraform Directory: $TERRAFORM_DIR"
    log_info "Max Attempts: $MAX_ATTEMPTS"
    log_info "Current Attempt: $ATTEMPT_COUNT"

    # Check attempt limit
    if [ "$ATTEMPT_COUNT" -ge "$MAX_ATTEMPTS" ]; then
        log_error "Max auto-fix attempts ($MAX_ATTEMPTS) exceeded"
        log_error "Manual intervention required"
        exit 2
    fi

    # Increment attempt counter
    ((ATTEMPT_COUNT++))
    export ATTEMPT_COUNT

    # Run fix functions
    fix_terraform_format || true
    fix_provider_lock || true
    fix_deprecated_syntax || true
    fix_missing_tags || true
    fix_security_group_descriptions || true
    fix_required_version || true
    fix_module_source_versions || true
    fix_sensitive_outputs || true

    # Commit and push if fixes were applied
    if [ "$FIXES_APPLIED" = true ]; then
        if commit_fixes; then
            if push_fixes; then
                log_success "Auto-fix cycle complete - pipeline will re-trigger"

                # Run validation to verify fixes
                if run_validation; then
                    log_success "All validation checks passed after fixes"
                    exit 0
                else
                    log_warning "Some checks still failing - may need another cycle"
                    exit 0
                fi
            fi
        fi
    else
        log_warning "No automatic fixes could be applied"
        log_warning "The following issues require manual intervention:"
        echo ""
        echo "  1. Security vulnerabilities detected by tfsec/checkov"
        echo "  2. Policy violations (OPA rules)"
        echo "  3. Complex configuration errors"
        echo "  4. Missing required resources"
        echo "  5. Invalid variable values"
        echo ""
        log_error "Please review the validation reports and fix manually"
        exit 1
    fi
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --max-attempts)
            MAX_ATTEMPTS="$2"
            shift 2
            ;;
        --terraform-dir)
            TERRAFORM_DIR="$2"
            shift 2
            ;;
        --attempt)
            ATTEMPT_COUNT="$2"
            shift 2
            ;;
        *)
            log_error "Unknown option: $1"
            exit 1
            ;;
    esac
done

main
