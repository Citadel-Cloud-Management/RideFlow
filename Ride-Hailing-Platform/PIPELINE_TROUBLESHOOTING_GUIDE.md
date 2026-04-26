# Azure DevOps Pipeline Troubleshooting Guide

**Organization:** citadelcloudmanagement
**Project:** RideHailing
**Pipelines URL:** https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

---

## Table of Contents

1. [Agent Issues](#agent-issues)
2. [Permission Errors](#permission-errors)
3. [Service Connection Failures](#service-connection-failures)
4. [Build Failures](#build-failures)
5. [Deployment Failures](#deployment-failures)
6. [Docker-Related Issues](#docker-related-issues)
7. [Network and Connectivity Issues](#network-and-connectivity-issues)
8. [Configuration and Variable Issues](#configuration-and-variable-issues)
9. [Test Failures](#test-failures)
10. [Performance and Timeout Issues](#performance-and-timeout-issues)

---

## Agent Issues

### Issue 1: No agents available to run the job

**Error Message:**
```
No hosted parallelism has been purchased or granted.
Waiting for a free hosted agent to become available.
```

**Symptoms:**
- Pipeline stuck in queue
- "Waiting for an agent" message
- No job execution

**Root Causes:**
1. Microsoft-hosted parallelism limit reached
2. No available agents in pool
3. Agent pool not configured
4. All agents busy

**Solutions:**

#### Solution 1: Check Parallelism Limits

```powershell
# Check organization parallelism
az devops configure --defaults organization=https://dev.azure.com/citadelcloudmanagement

# Contact organization admin to:
# 1. Purchase additional parallel jobs
# 2. Request free parallelism for open source projects
```

#### Solution 2: Use Self-Hosted Agent

```bash
# Download agent
mkdir azagent && cd azagent
curl -O https://vstsagentpackage.azureedge.net/agent/3.236.0/vsts-agent-linux-x64-3.236.0.tar.gz
tar zxvf vsts-agent-linux-x64-3.236.0.tar.gz

# Configure agent
./config.sh

# Provide:
# - Server URL: https://dev.azure.com/citadelcloudmanagement
# - PAT token
# - Agent pool: Default
# - Agent name: MyAgent

# Run agent
./run.sh

# Or install as service
sudo ./svc.sh install
sudo ./svc.sh start
```

#### Solution 3: Wait for Agent Availability

```powershell
# Check agent status
az pipelines pool list --organization https://dev.azure.com/citadelcloudmanagement

# Monitor agent availability
az pipelines agent list --pool-id <pool-id> --organization https://dev.azure.com/citadelcloudmanagement
```

**Prevention:**
- Use self-hosted agents for critical pipelines
- Purchase additional parallelism
- Schedule builds during off-peak hours
- Optimize build duration to free up agents faster

---

### Issue 2: Agent disconnected during build

**Error Message:**
```
The agent has been disconnected from the server.
The task has been canceled.
```

**Symptoms:**
- Build fails mid-execution
- Agent shows offline
- Connection timeout errors

**Root Causes:**
1. Network connectivity issues
2. Agent service crashed
3. Agent machine restarted
4. Resource exhaustion (CPU/Memory)

**Solutions:**

#### Solution 1: Check Agent Status

```powershell
# For self-hosted agents
# On agent machine:
cd /path/to/agent

# Check service status
./svc.sh status

# View logs
tail -f _diag/Agent_*.log

# Restart agent
./svc.sh restart
```

#### Solution 2: Verify Network Connectivity

```bash
# Test connection to Azure DevOps
ping dev.azure.com

# Test HTTPS connectivity
curl -I https://dev.azure.com

# Check firewall rules
# Ensure outbound HTTPS (443) is allowed
```

#### Solution 3: Check Agent Resources

```bash
# Check CPU usage
top -bn1 | grep "Cpu(s)"

# Check memory
free -m

# Check disk space
df -h

# Review system logs
journalctl -u vsts.agent.* -f
```

#### Solution 4: Re-register Agent

```bash
# Stop and remove agent
./svc.sh stop
./svc.sh uninstall

# Remove agent from pool in Azure DevOps UI

# Re-configure agent
./config.sh remove
./config.sh

# Reinstall service
sudo ./svc.sh install
sudo ./svc.sh start
```

**Prevention:**
- Monitor agent health regularly
- Set up agent alerts
- Ensure stable network connection
- Provision adequate resources
- Use agent pool with multiple agents

---

### Issue 3: Agent pool not found

**Error Message:**
```
Pool not found: 'MyPool'
```

**Symptoms:**
- Pipeline fails at queue time
- Cannot find specified agent pool

**Root Causes:**
1. Agent pool name misspelled
2. Agent pool doesn't exist
3. No access to agent pool
4. Pool deleted or renamed

**Solutions:**

#### Solution 1: List Available Pools

```powershell
# List all agent pools
az pipelines pool list --organization https://dev.azure.com/citadelcloudmanagement --output table

# Find correct pool name and ID
```

#### Solution 2: Create Agent Pool

```powershell
# Create new agent pool
az pipelines pool create --name "MyPool" --organization https://dev.azure.com/citadelcloudmanagement

# Or via Azure DevOps UI:
# Project Settings > Agent pools > Add pool
```

#### Solution 3: Fix Pipeline Configuration

```yaml
# In azure-pipelines.yml
pool:
  name: 'Azure Pipelines'  # Correct name
  vmImage: 'ubuntu-latest'

# Or for self-hosted:
pool:
  name: 'Default'  # Use exact pool name
```

#### Solution 4: Grant Pool Access

```powershell
# Grant project access to pool
# In Azure DevOps UI:
# Project Settings > Agent pools > Security
# Add project or user with User role
```

**Prevention:**
- Use organization-level agent pools
- Document pool naming conventions
- Verify pool name in pipeline YAML
- Set up alerts for pool configuration changes

---

## Permission Errors

### Issue 1: Insufficient permissions to access repository

**Error Message:**
```
TF401019: The Git repository with name or identifier <repo> does not exist or you do not have permissions for the operation you are attempting.
```

**Symptoms:**
- Cannot clone repository
- Checkout step fails
- Source code not accessible

**Root Causes:**
1. Build service account lacks repo permissions
2. Repository access restricted
3. Token expired or invalid
4. Wrong repository path

**Solutions:**

#### Solution 1: Grant Repository Permissions

```powershell
# Via Azure DevOps UI:
# Project Settings > Repositories > Security
# Find: "[Project] Build Service ([Organization])"
# Grant: Read permissions

# Or for specific repo:
# Repos > [Repository] > Settings > Security
# Add Build Service account with Read permission
```

#### Solution 2: Enable Job Authorization Scope

```yaml
# In azure-pipelines.yml, temporarily try:
resources:
  repositories:
  - repository: myrepo
    type: git
    name: RideHailing/RideFlow
    ref: refs/heads/develop

# Or in Project Settings:
# Pipelines > Settings
# Enable "Limit job authorization scope to current project for non-release pipelines"
```

#### Solution 3: Use Personal Access Token

```yaml
# Create PAT with Code (Read) permission
# Store in variable group or pipeline variable

steps:
- checkout: git://<PAT>@dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideFlow
```

**Prevention:**
- Always grant Build Service account repository access
- Use project-level permissions
- Regularly audit repository permissions
- Document required permissions

---

### Issue 2: Insufficient permissions to create/update service connections

**Error Message:**
```
Access denied. User needs Create or Update permission for service connections.
```

**Symptoms:**
- Cannot create service connection
- Cannot use existing service connection
- Deployment tasks fail

**Root Causes:**
1. User lacks service connection permissions
2. Service connection not authorized for pipeline
3. Service principal permissions insufficient

**Solutions:**

#### Solution 1: Grant Service Connection Permissions

```powershell
# Via Azure DevOps UI:
# Project Settings > Service connections
# Select connection > Security
# Add user with Administrator or User role
```

#### Solution 2: Authorize Pipeline

```yaml
# When pipeline first uses service connection:
# 1. Pipeline run will wait for authorization
# 2. Navigate to pipeline run
# 3. Click "Permit" to authorize

# Or pre-authorize:
# Service connections > [Connection] > Security
# Enable "Grant access permission to all pipelines"
```

#### Solution 3: Fix Service Principal Permissions

```powershell
# For Azure service connection
# Check service principal roles
az role assignment list --assignee <service-principal-id>

# Grant required roles
az role assignment create \
  --assignee <service-principal-id> \
  --role Contributor \
  --scope /subscriptions/<subscription-id>/resourceGroups/<rg-name>
```

**Prevention:**
- Document service connection requirements
- Use project-level service connections
- Grant access to all pipelines (for non-sensitive connections)
- Regular permission audits

---

### Issue 3: Access denied to Key Vault secrets

**Error Message:**
```
The user, group or application 'appid=<id>' does not have secrets get permission on key vault '<vault-name>'.
```

**Symptoms:**
- Cannot retrieve Key Vault secrets
- Pipeline variable group fails
- Missing configuration values

**Root Causes:**
1. Service principal lacks Key Vault permissions
2. Key Vault access policies not configured
3. Network restrictions blocking access
4. Key Vault soft-deleted

**Solutions:**

#### Solution 1: Grant Key Vault Permissions

```powershell
# Get service principal object ID
az ad sp show --id <service-principal-app-id> --query objectId -o tsv

# Grant Get and List secrets permissions
az keyvault set-policy \
  --name <vault-name> \
  --object-id <service-principal-object-id> \
  --secret-permissions get list
```

#### Solution 2: Configure Variable Group

```powershell
# Via Azure DevOps UI:
# Pipelines > Library > Variable groups
# Create new group linked to Key Vault
# Authorize connection
# Select secrets to expose
```

#### Solution 3: Check Network Access

```powershell
# Check Key Vault firewall rules
az keyvault network-rule list --name <vault-name>

# Add agent IP to allowed IPs if needed
az keyvault network-rule add \
  --name <vault-name> \
  --ip-address <agent-ip>

# Or allow Azure services
az keyvault update \
  --name <vault-name> \
  --bypass AzureServices
```

**Prevention:**
- Use managed identities where possible
- Document Key Vault access requirements
- Implement least privilege access
- Monitor Key Vault access logs

---

## Service Connection Failures

### Issue 1: Azure Resource Manager connection failed

**Error Message:**
```
##[error]Failed to get resource ID for resource type 'Microsoft.Web/sites' and resource name '<name>'.
Error: Could not fetch access token for Azure. Verify if the Service Principal used is valid and not expired.
```

**Symptoms:**
- Cannot connect to Azure subscription
- Deployment tasks fail
- Service principal authentication error

**Root Causes:**
1. Service principal expired
2. Secret/certificate expired
3. Wrong credentials
4. Service principal deleted
5. Insufficient Azure permissions

**Solutions:**

#### Solution 1: Renew Service Principal Secret

```powershell
# Create new secret
az ad sp credential reset --id <service-principal-app-id>

# Update service connection with new secret
# Project Settings > Service connections > [Connection] > Edit
# Enter new secret
```

#### Solution 2: Verify Service Principal

```powershell
# Check service principal exists
az ad sp show --id <app-id>

# Check subscription access
az role assignment list --assignee <app-id> --subscription <subscription-id>

# Test authentication
az login --service-principal \
  --username <app-id> \
  --password <secret> \
  --tenant <tenant-id>
```

#### Solution 3: Recreate Service Connection

```powershell
# Via Azure DevOps UI:
# Project Settings > Service connections > New service connection
# Azure Resource Manager > Service principal (automatic)
# Select subscription and resource group
# Name: AzureRM-Connection
# Grant access permission to all pipelines
```

#### Solution 4: Grant Required Permissions

```powershell
# Grant Contributor role at subscription level
az role assignment create \
  --assignee <service-principal-id> \
  --role Contributor \
  --subscription <subscription-id>

# Or at resource group level
az role assignment create \
  --assignee <service-principal-id> \
  --role Contributor \
  --scope /subscriptions/<subscription-id>/resourceGroups/<rg-name>
```

**Prevention:**
- Set up secret expiration alerts
- Use managed identities where possible
- Rotate secrets before expiration
- Document service connection configurations
- Regular testing of service connections

---

### Issue 2: Docker registry connection failed

**Error Message:**
```
##[error]Error response from daemon: Get https://<registry>.azurecr.io/v2/: unauthorized: authentication required
```

**Symptoms:**
- Cannot push/pull Docker images
- Registry authentication fails
- Build fails at Docker push step

**Root Causes:**
1. Registry credentials invalid
2. Service principal lacks ACR permissions
3. Registry admin account disabled
4. Network connectivity issues

**Solutions:**

#### Solution 1: Verify ACR Access

```powershell
# Check ACR exists and is accessible
az acr show --name <registry-name>

# Test login
az acr login --name <registry-name>

# List images
az acr repository list --name <registry-name>
```

#### Solution 2: Grant ACR Permissions

```powershell
# Get ACR resource ID
ACR_ID=$(az acr show --name <registry-name> --query id -o tsv)

# Grant AcrPush role (push and pull)
az role assignment create \
  --assignee <service-principal-id> \
  --role AcrPush \
  --scope $ACR_ID

# Or AcrPull role (pull only)
az role assignment create \
  --assignee <service-principal-id> \
  --role AcrPull \
  --scope $ACR_ID
```

#### Solution 3: Enable Admin Account (Temporary)

```powershell
# Enable admin account
az acr update --name <registry-name> --admin-enabled true

# Get credentials
az acr credential show --name <registry-name>

# Update service connection with admin credentials
# Not recommended for production!
```

#### Solution 4: Recreate Docker Registry Service Connection

```yaml
# Via Azure DevOps UI:
# Project Settings > Service connections > New service connection
# Docker Registry > Azure Container Registry
# Authentication Type: Service Principal
# Select subscription and registry
# Name: ACR-Connection
```

**Prevention:**
- Use service principal authentication
- Grant appropriate ACR roles
- Regular credential rotation
- Monitor ACR access logs
- Test service connections regularly

---

### Issue 3: Kubernetes service connection failed

**Error Message:**
```
##[error]Unable to connect to the server: dial tcp: lookup <cluster>.hcp.<region>.azmk8s.io: no such host
```

**Symptoms:**
- Cannot connect to Kubernetes cluster
- kubectl commands fail
- Deployment tasks error

**Root Causes:**
1. Cluster doesn't exist
2. Cluster private endpoint
3. Wrong kubeconfig
4. Service account permissions
5. Network connectivity

**Solutions:**

#### Solution 1: Verify Cluster Access

```bash
# Check cluster exists
az aks show --name <cluster-name> --resource-group <rg-name>

# Get credentials
az aks get-credentials --name <cluster-name> --resource-group <rg-name>

# Test connection
kubectl cluster-info
kubectl get nodes
```

#### Solution 2: Create Service Connection

```powershell
# Via Azure DevOps UI:
# Project Settings > Service connections > New service connection
# Kubernetes > Azure Subscription
# Select cluster
# Namespace: default (or your namespace)
# Name: AKS-Connection
```

#### Solution 3: Configure Service Account

```yaml
# Create service account in cluster
apiVersion: v1
kind: ServiceAccount
metadata:
  name: azure-pipelines
  namespace: default
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: azure-pipelines
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: cluster-admin
subjects:
- kind: ServiceAccount
  name: azure-pipelines
  namespace: default
```

```bash
# Apply configuration
kubectl apply -f service-account.yaml

# Get service account token
kubectl get secret $(kubectl get sa azure-pipelines -o jsonpath='{.secrets[0].name}') -o jsonpath='{.data.token}' | base64 --decode
```

#### Solution 4: Handle Private Cluster

```powershell
# For private clusters, use self-hosted agent
# Agent must be in same VNet or have VPN access

# Check private endpoint
az aks show --name <cluster-name> --resource-group <rg-name> --query "apiServerAccessProfile"

# Enable public access temporarily (not recommended)
az aks update --name <cluster-name> --resource-group <rg-name> --api-server-authorized-ip-ranges <agent-ip>/32
```

**Prevention:**
- Document cluster access requirements
- Use managed identity where possible
- Keep kubeconfig updated
- Regular service account token rotation
- Monitor cluster access logs

---

## Build Failures

### Issue 1: Dependency resolution failed

**Error Message:**
```
npm ERR! code ERESOLVE
npm ERR! ERESOLVE unable to resolve dependency tree
```

**Symptoms:**
- npm/yarn/pnpm install fails
- Package conflicts
- Missing dependencies

**Root Causes:**
1. Package version conflicts
2. Private registry authentication
3. Network connectivity
4. Corrupted package cache
5. Lock file outdated

**Solutions:**

#### Solution 1: Clear Cache and Reinstall

```yaml
steps:
- task: Cache@2
  inputs:
    key: 'npm | "$(Agent.OS)" | package-lock.json'
    path: $(npm_config_cache)
    cacheHitVar: CACHE_RESTORED

- script: |
    npm cache clean --force
    rm -rf node_modules package-lock.json
    npm install
  displayName: 'Clean install dependencies'
```

#### Solution 2: Update Lock File

```bash
# Locally update lock file
npm update
npm install

# Commit updated lock file
git add package-lock.json
git commit -m "chore: update package lock file"
git push
```

#### Solution 3: Use Legacy Peer Deps

```yaml
- script: npm install --legacy-peer-deps
  displayName: 'Install dependencies (legacy peer deps)'
```

#### Solution 4: Authenticate to Private Registry

```yaml
- task: npmAuthenticate@0
  inputs:
    workingFile: .npmrc
    customEndpoint: 'npm-registry-connection'

- script: npm install
  displayName: 'Install dependencies'
```

**Prevention:**
- Commit lock files
- Pin dependency versions
- Regular dependency updates
- Use dependency scanning
- Document private registry setup

---

### Issue 2: Build script failed

**Error Message:**
```
##[error]Process completed with exit code 1.
```

**Symptoms:**
- Compilation errors
- TypeScript errors
- Build process exits with error

**Root Causes:**
1. Code syntax errors
2. Type errors
3. Missing files
4. Build configuration issues
5. Environment variable missing

**Solutions:**

#### Solution 1: Check Build Logs

```powershell
# Get detailed logs
.\scripts\test-pipeline.ps1 -Action Logs -BuildId <build-id> -OutputFormat Detailed

# Look for actual error messages
```

#### Solution 2: Build Locally

```bash
# Run same build command locally
npm run build

# Or with same environment
NODE_ENV=production npm run build

# Check for differences
```

#### Solution 3: Fix TypeScript Errors

```yaml
- script: |
    npm run lint
    npm run type-check
    npm run build
  displayName: 'Lint, type-check, and build'
```

#### Solution 4: Verify Environment Variables

```yaml
variables:
  NODE_ENV: 'production'
  API_URL: 'https://api.rideflow.com'

steps:
- script: |
    echo "NODE_ENV: $NODE_ENV"
    echo "API_URL: $API_URL"
    npm run build
  displayName: 'Build with environment variables'
```

**Prevention:**
- Run builds locally before committing
- Use pre-commit hooks
- Implement linting
- Type check in IDE
- Document build requirements

---

### Issue 3: Test failures

**Error Message:**
```
##[error]Tests failed with 5 errors
```

**Symptoms:**
- Unit tests fail
- Integration tests fail
- Test coverage below threshold

**Root Causes:**
1. Code changes broke tests
2. Test environment issues
3. Test data missing
4. Timing issues (flaky tests)
5. Dependencies not mocked

**Solutions:**

#### Solution 1: Run Tests Locally

```bash
# Run all tests
npm test

# Run specific test file
npm test -- auth.test.ts

# Run with coverage
npm test -- --coverage

# Debug tests
npm test -- --runInBand --detectOpenHandles
```

#### Solution 2: Fix Flaky Tests

```javascript
// Add proper async handling
describe('Auth Service', () => {
  it('should authenticate user', async () => {
    jest.setTimeout(10000); // Increase timeout

    const result = await authService.login(credentials);

    expect(result).toBeDefined();
  });
});

// Use proper cleanup
afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});
```

#### Solution 3: Configure Test Environment

```yaml
steps:
- script: |
    export NODE_ENV=test
    export DATABASE_URL=mongodb://localhost:27017/test
    npm test
  displayName: 'Run tests'

services:
  mongodb:
    image: mongo:latest
    ports:
      - 27017:27017
```

#### Solution 4: Handle Test Coverage

```yaml
- script: npm test -- --coverage --coverageThreshold='{"global":{"branches":80,"functions":80,"lines":80,"statements":80}}'
  displayName: 'Run tests with coverage threshold'
  continueOnError: false

- task: PublishCodeCoverageResults@1
  inputs:
    codeCoverageTool: 'Cobertura'
    summaryFileLocation: '$(System.DefaultWorkingDirectory)/coverage/cobertura-coverage.xml'
```

**Prevention:**
- Write stable tests
- Avoid time-dependent tests
- Mock external dependencies
- Use test fixtures
- Regular test maintenance
- Monitor test metrics

---

## Deployment Failures

### Issue 1: Kubernetes deployment failed

**Error Message:**
```
##[error]Error from server (BadRequest): error when creating "deployment.yaml": Deployment in version "v1" cannot be handled as a Deployment
```

**Symptoms:**
- kubectl apply fails
- Pods not created
- Deployment not updated

**Root Causes:**
1. Invalid YAML syntax
2. Resource version mismatch
3. Namespace doesn't exist
4. Image pull errors
5. Resource quota exceeded

**Solutions:**

#### Solution 1: Validate YAML

```bash
# Validate manifest locally
kubectl apply --dry-run=client -f deployment.yaml

# Check for errors
kubectl apply --validate=true -f deployment.yaml

# Use kubeval
kubeval deployment.yaml
```

#### Solution 2: Check Namespace

```bash
# Verify namespace exists
kubectl get namespaces

# Create namespace if needed
kubectl create namespace rideflow-dev

# Or in manifest
apiVersion: v1
kind: Namespace
metadata:
  name: rideflow-dev
```

#### Solution 3: Debug Image Pull

```bash
# Check pod status
kubectl get pods -n rideflow-dev

# Describe pod for events
kubectl describe pod <pod-name> -n rideflow-dev

# Check image pull secret
kubectl get secrets -n rideflow-dev
kubectl describe secret <secret-name> -n rideflow-dev

# Create image pull secret
kubectl create secret docker-registry acr-secret \
  --docker-server=<registry>.azurecr.io \
  --docker-username=<username> \
  --docker-password=<password> \
  --namespace=rideflow-dev
```

#### Solution 4: Check Resources

```bash
# Check node resources
kubectl top nodes

# Check pod resources
kubectl top pods -n rideflow-dev

# Check resource quotas
kubectl describe resourcequota -n rideflow-dev

# Adjust resource requests/limits
```

```yaml
spec:
  containers:
  - name: auth-service
    image: registry.azurecr.io/auth-service:latest
    resources:
      requests:
        memory: "128Mi"
        cpu: "100m"
      limits:
        memory: "256Mi"
        cpu: "500m"
```

**Prevention:**
- Validate manifests in PR builds
- Use Helm for complex deployments
- Implement resource quotas properly
- Monitor cluster capacity
- Use deployment strategies (rolling, blue-green)

---

### Issue 2: Azure App Service deployment failed

**Error Message:**
```
##[error]Failed to deploy web package to App Service.
Error: Conflict (CODE: 409)
```

**Symptoms:**
- Deployment times out
- Site not responding
- Old version still running

**Root Causes:**
1. Deployment lock
2. App Service plan insufficient
3. Deployment script errors
4. Configuration errors
5. Previous deployment stuck

**Solutions:**

#### Solution 1: Stop and Redeploy

```powershell
# Stop app service
az webapp stop --name <app-name> --resource-group <rg-name>

# Wait a moment
Start-Sleep -Seconds 10

# Start app service
az webapp start --name <app-name> --resource-group <rg-name>

# Retry deployment
```

#### Solution 2: Use Deployment Slots

```yaml
- task: AzureWebApp@1
  inputs:
    azureSubscription: 'Azure-Connection'
    appName: '<app-name>'
    deployToSlotOrASE: true
    resourceGroupName: '<rg-name>'
    slotName: 'staging'
    package: '$(System.DefaultWorkingDirectory)/**/*.zip'

- task: AzureAppServiceManage@0
  inputs:
    azureSubscription: 'Azure-Connection'
    action: 'Swap Slots'
    webAppName: '<app-name>'
    resourceGroupName: '<rg-name>'
    sourceSlot: 'staging'
```

#### Solution 3: Check App Service Logs

```powershell
# Stream logs
az webapp log tail --name <app-name> --resource-group <rg-name>

# Download logs
az webapp log download --name <app-name> --resource-group <rg-name> --log-file logs.zip
```

#### Solution 4: Verify Configuration

```powershell
# Check app settings
az webapp config appsettings list --name <app-name> --resource-group <rg-name>

# Update if needed
az webapp config appsettings set --name <app-name> --resource-group <rg-name> --settings KEY=VALUE
```

**Prevention:**
- Use deployment slots
- Implement health checks
- Set appropriate timeouts
- Monitor deployment metrics
- Implement rollback strategy

---

### Issue 3: Database migration failed

**Error Message:**
```
##[error]Migration failed: Error: connect ECONNREFUSED
```

**Symptoms:**
- Cannot connect to database
- Migration script errors
- Data inconsistency

**Root Causes:**
1. Database connection string wrong
2. Firewall blocking access
3. Migration script errors
4. Database locked
5. Credentials invalid

**Solutions:**

#### Solution 1: Verify Connection

```yaml
steps:
- script: |
    # Test database connection
    npm run db:test-connection

    # Show connection string (hide password)
    echo "Database: ${DATABASE_URL//:[^@]*@/:***@}"
  displayName: 'Test database connection'
```

#### Solution 2: Add Agent IP to Firewall

```powershell
# Get agent IP
$agentIP = (Invoke-WebRequest -Uri "https://api.ipify.org").Content

# Add to SQL Server firewall
az sql server firewall-rule create \
  --resource-group <rg-name> \
  --server <server-name> \
  --name "AzureDevOps-Agent" \
  --start-ip-address $agentIP \
  --end-ip-address $agentIP
```

#### Solution 3: Run Migrations Safely

```yaml
- script: |
    # Backup database first
    npm run db:backup

    # Run migrations
    npm run db:migrate

    # Verify migrations
    npm run db:verify
  displayName: 'Run database migrations'
  continueOnError: false
```

#### Solution 4: Handle Migration Errors

```javascript
// In migration script
try {
  await db.migrate.latest();
  console.log('Migrations completed successfully');
} catch (error) {
  console.error('Migration failed:', error);

  // Rollback
  await db.migrate.rollback();
  console.log('Rolled back failed migration');

  throw error;
}
```

**Prevention:**
- Test migrations locally first
- Use migration tools (Flyway, Liquibase)
- Implement rollback procedures
- Backup before migrations
- Run migrations in maintenance window
- Use connection pooling

---

## Docker-Related Issues

### Issue 1: Docker build out of memory

**Error Message:**
```
##[error]Error response from daemon: OCI runtime create failed: container_linux.go:349: starting container process caused "process_linux.go:319: getting the final child's pid from pipe caused \"EOF\"": unknown
```

**Symptoms:**
- Docker build fails
- Out of memory errors
- Build crashes

**Root Causes:**
1. Agent memory insufficient
2. Docker daemon memory limits
3. Large build context
4. Memory-intensive operations

**Solutions:**

#### Solution 1: Optimize Dockerfile

```dockerfile
# Use multi-stage builds
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

FROM node:18-alpine AS runtime
COPY --from=builder /app/node_modules ./node_modules
COPY . .
CMD ["node", "dist/index.js"]
```

#### Solution 2: Reduce Build Context

```dockerignore
# .dockerignore
node_modules
.git
*.md
tests
coverage
.vscode
*.log
```

#### Solution 3: Increase Docker Memory

```yaml
# For self-hosted agent
# Edit Docker daemon config (/etc/docker/daemon.json)
{
  "default-ulimits": {
    "memlock": {
      "Hard": -1,
      "Name": "memlock",
      "Soft": -1
    }
  }
}
```

#### Solution 4: Use BuildKit

```yaml
- script: |
    export DOCKER_BUILDKIT=1
    docker build -t myapp:latest .
  displayName: 'Build Docker image with BuildKit'
```

**Prevention:**
- Optimize Dockerfile layers
- Use .dockerignore
- Clean up intermediate layers
- Use smaller base images
- Monitor build metrics

---

### Issue 2: Docker push rate limit exceeded

**Error Message:**
```
ERROR: toomanyrequests: You have reached your pull rate limit.
```

**Symptoms:**
- Cannot pull base images
- Push fails
- Rate limit errors

**Root Causes:**
1. Docker Hub rate limits
2. Anonymous pulls
3. Too many builds

**Solutions:**

#### Solution 1: Authenticate to Docker Hub

```yaml
- task: Docker@2
  displayName: 'Login to Docker Hub'
  inputs:
    command: login
    containerRegistry: 'DockerHub-Connection'

- task: Docker@2
  displayName: 'Build image'
  inputs:
    command: build
    Dockerfile: '**/Dockerfile'
```

#### Solution 2: Use Alternative Registries

```dockerfile
# Instead of Docker Hub
FROM node:18-alpine

# Use Microsoft Container Registry
FROM mcr.microsoft.com/dotnet/aspnet:7.0

# Or cache in your ACR
FROM myregistry.azurecr.io/node:18-alpine
```

#### Solution 3: Cache Base Images

```yaml
- script: |
    # Pull and tag base image to ACR
    docker pull node:18-alpine
    docker tag node:18-alpine myregistry.azurecr.io/cache/node:18-alpine
    docker push myregistry.azurecr.io/cache/node:18-alpine
  displayName: 'Cache base image in ACR'
```

**Prevention:**
- Use authenticated pulls
- Cache base images in private registry
- Use alternative registries
- Implement image caching

---

## Network and Connectivity Issues

### Issue 1: Unable to reach external services

**Error Message:**
```
##[error]Error: getaddrinfo ENOTFOUND api.external-service.com
```

**Symptoms:**
- Cannot reach external APIs
- DNS resolution fails
- Timeouts

**Root Causes:**
1. Network connectivity issues
2. Firewall blocking traffic
3. DNS issues
4. Service down

**Solutions:**

#### Solution 1: Test Connectivity

```yaml
- script: |
    # Test DNS resolution
    nslookup api.external-service.com

    # Test connectivity
    curl -I https://api.external-service.com

    # Test with timeout
    curl -m 10 https://api.external-service.com
  displayName: 'Test connectivity'
```

#### Solution 2: Configure Proxy

```yaml
variables:
  HTTP_PROXY: 'http://proxy.company.com:8080'
  HTTPS_PROXY: 'http://proxy.company.com:8080'
  NO_PROXY: 'localhost,127.0.0.1,.company.com'

steps:
- script: |
    export HTTP_PROXY=$HTTP_PROXY
    export HTTPS_PROXY=$HTTPS_PROXY
    npm install
  displayName: 'Install with proxy'
```

#### Solution 3: Add Retry Logic

```yaml
- powershell: |
    $maxRetries = 3
    $retryCount = 0
    $success = $false

    while (-not $success -and $retryCount -lt $maxRetries) {
      try {
        Invoke-RestMethod -Uri "https://api.external-service.com" -Method Get
        $success = $true
      }
      catch {
        $retryCount++
        Write-Host "Retry $retryCount of $maxRetries"
        Start-Sleep -Seconds 5
      }
    }
  displayName: 'Call API with retries'
```

**Prevention:**
- Test connectivity in pre-build steps
- Document network requirements
- Use retry logic
- Monitor external service status
- Implement circuit breakers

---

## Configuration and Variable Issues

### Issue 1: Variable not found

**Error Message:**
```
##[error]The variable $(API_KEY) is not defined
```

**Symptoms:**
- Variables show as empty
- Configuration missing
- Application fails to start

**Root Causes:**
1. Variable not defined
2. Wrong variable scope
3. Variable group not linked
4. Typo in variable name

**Solutions:**

#### Solution 1: Define Variables

```yaml
variables:
  API_KEY: 'your-api-key'
  DATABASE_URL: $(DatabaseURL)  # From variable group

steps:
- script: |
    echo "API_KEY is set: $(API_KEY)"
  displayName: 'Verify variables'
```

#### Solution 2: Link Variable Group

```yaml
variables:
- group: 'Production-Variables'
- name: 'Environment'
  value: 'production'
```

#### Solution 3: Use Runtime Parameters

```yaml
parameters:
- name: environment
  type: string
  default: 'dev'
  values:
  - dev
  - staging
  - prod

variables:
  API_URL: ${{ if eq(parameters.environment, 'prod') }}:
    value: 'https://api.rideflow.com'
  ${{ else }}:
    value: 'https://api-${{ parameters.environment }}.rideflow.com'
```

**Prevention:**
- Document required variables
- Use variable templates
- Validate variables in pre-build
- Use variable groups
- Implement naming conventions

---

## Test Failures

### Issue 1: Flaky tests

**Symptoms:**
- Tests pass sometimes, fail other times
- Non-deterministic failures
- Timeout errors

**Solutions:**

```javascript
// Fix timing issues
jest.setTimeout(30000);

// Use proper async/await
test('async operation', async () => {
  await expect(asyncFunction()).resolves.toBe(expected);
});

// Add proper cleanup
afterEach(async () => {
  await cleanup();
  jest.clearAllTimers();
});

// Mock dates
jest.useFakeTimers();
jest.setSystemTime(new Date('2024-01-01'));
```

---

## Performance and Timeout Issues

### Issue 1: Job timeout

**Error Message:**
```
##[error]The job has exceeded the maximum execution time of 60 minutes.
```

**Solutions:**

```yaml
jobs:
- job: Build
  timeoutInMinutes: 120  # Increase timeout

  steps:
  - script: npm run build
    timeoutInMinutes: 30  # Task-specific timeout
```

### Issue 2: Slow builds

**Solutions:**

```yaml
# Use caching
- task: Cache@2
  inputs:
    key: 'npm | "$(Agent.OS)" | package-lock.json'
    path: $(npm_config_cache)

# Parallelize jobs
jobs:
- job: BuildService1
  steps: ...
- job: BuildService2
  steps: ...

# Optimize Docker builds
- script: |
    export DOCKER_BUILDKIT=1
    docker build --cache-from myapp:latest -t myapp:$(Build.BuildId) .
```

---

## Quick Diagnostic Commands

```powershell
# Check pipeline health
.\scripts\pipeline-health-check.ps1

# Get recent build logs
.\scripts\test-pipeline.ps1 -Action Logs -BuildId <build-id>

# Test service connections
az devops service-endpoint list --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# Check agent status
az pipelines agent list --pool-id <pool-id> --organization https://dev.azure.com/citadelcloudmanagement

# Verify ACR access
az acr login --name <registry-name>
az acr repository list --name <registry-name>

# Test AKS connection
az aks get-credentials --name <cluster-name> --resource-group <rg-name>
kubectl cluster-info

# Check Azure permissions
az role assignment list --assignee <service-principal-id>
```

---

**Last Updated:** 2025-12-02
**Version:** 1.0.0
**Maintained by:** Azure DevOps Pipeline Testing Specialist
