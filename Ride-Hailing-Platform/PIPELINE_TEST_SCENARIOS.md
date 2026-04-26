# Azure DevOps Pipeline Test Scenarios

**Organization:** citadelcloudmanagement
**Project:** RideHailing
**Pipelines URL:** https://dev.azure.com/citadelcloudmanagement/RideHailing/_build

---

## Table of Contents

1. [Test Scenario 1: CI Pipeline on Develop Branch](#test-scenario-1-ci-pipeline-on-develop-branch)
2. [Test Scenario 2: Build Pipeline for Microservices](#test-scenario-2-build-pipeline-for-microservices)
3. [Test Scenario 3: Docker Image Build and Push](#test-scenario-3-docker-image-build-and-push)
4. [Test Scenario 4: Artifact Publishing](#test-scenario-4-artifact-publishing)
5. [Test Scenario 5: Multi-Stage Deployment](#test-scenario-5-multi-stage-deployment)
6. [Test Scenario 6: Pull Request Validation](#test-scenario-6-pull-request-validation)
7. [Test Scenario 7: Security Scanning](#test-scenario-7-security-scanning)
8. [Test Scenario 8: Performance Testing](#test-scenario-8-performance-testing)

---

## Test Scenario 1: CI Pipeline on Develop Branch

### Objective
Validate that the Continuous Integration pipeline successfully builds, tests, and packages code from the develop branch.

### Prerequisites
- [ ] Develop branch exists and has recent commits
- [ ] CI pipeline is configured with develop branch trigger
- [ ] Service connections configured
- [ ] Build agent available

### Test Steps

#### Step 1: Prepare Code Changes

```bash
# Clone repository
git clone https://dev.azure.com/citadelcloudmanagement/RideHailing/_git/RideFlow
cd RideFlow

# Switch to develop branch
git checkout develop

# Make a test change
echo "// Test change for CI pipeline" >> backend/services/auth-service/src/index.js

# Commit and push
git add .
git commit -m "test: Trigger CI pipeline test"
git push origin develop
```

#### Step 2: Trigger Pipeline

**Option A: Automatic Trigger (from git push)**
- Pipeline should automatically trigger on push
- Monitor Azure DevOps portal for new run

**Option B: Manual Trigger**
```powershell
# Using test script
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "CI-Pipeline" -Branch "develop" -WaitForCompletion

# Or using Azure CLI
az pipelines run --name "CI-Pipeline" --branch develop --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing
```

#### Step 3: Monitor Execution

```powershell
# Get the build ID from output, then monitor
.\scripts\test-pipeline.ps1 -Action Monitor -BuildId <build-id>

# Or watch in real-time
az pipelines runs show --id <run-id> --open
```

#### Step 4: Verify Build Stages

**Expected Stages:**
1. **Checkout** - Source code retrieved
2. **Restore Dependencies** - npm/pnpm packages installed
3. **Build** - TypeScript compilation successful
4. **Lint** - Code style validation passed
5. **Unit Tests** - All tests passed
6. **Code Coverage** - Coverage threshold met
7. **Package** - Artifacts created

#### Step 5: Validate Results

```powershell
# Get build status
.\scripts\test-pipeline.ps1 -Action Status -BuildId <build-id>

# Review logs
.\scripts\test-pipeline.ps1 -Action Logs -BuildId <build-id> -OutputFormat Detailed

# Check test results
az pipelines runs test list --run-id <run-id>
```

### Expected Results

- [ ] Pipeline triggered successfully
- [ ] All stages completed
- [ ] Build status: Succeeded
- [ ] All unit tests passed (100% pass rate)
- [ ] Code coverage >= 80%
- [ ] No linting errors
- [ ] Build artifacts created

### Success Criteria

| Metric | Expected Value |
|--------|---------------|
| Build Status | Succeeded |
| Duration | < 10 minutes |
| Test Pass Rate | 100% |
| Code Coverage | >= 80% |
| Linting Errors | 0 |
| Build Artifacts | Created |

### Validation Checklist

- [ ] Build completed without errors
- [ ] Test results published
- [ ] Code coverage report available
- [ ] Build artifacts downloadable
- [ ] Build logs accessible
- [ ] Team notified (if configured)

### Troubleshooting

If pipeline fails:
1. Check build logs for errors
2. Verify dependencies resolved correctly
3. Run tests locally: `npm test`
4. Check for breaking changes
5. Review recent commits

### Cleanup

```bash
# Revert test commit if needed
git revert HEAD
git push origin develop
```

---

## Test Scenario 2: Build Pipeline for Microservices

### Objective
Validate that each microservice can be built independently and all services build successfully together.

### Prerequisites
- [ ] All microservices have Dockerfile
- [ ] Build pipeline configured
- [ ] Docker registry accessible

### Services to Test
1. auth-service
2. ride-service
3. payment-service
4. loyalty-service
5. subscription-service
6. admin-service
7. api-gateway

### Test Steps

#### Step 1: Individual Service Build

```powershell
# Build auth-service
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Build-AuthService" -Branch "develop" -WaitForCompletion

# Verify build
docker pull <registry>.azurecr.io/rideflow/auth-service:latest
docker run --rm <registry>.azurecr.io/rideflow/auth-service:latest --version
```

#### Step 2: Multi-Service Build

```powershell
# Trigger build pipeline for all services
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Build-AllServices" -Branch "develop"

# Monitor progress
.\scripts\test-pipeline.ps1 -Action Monitor -BuildId <build-id>
```

#### Step 3: Verify Build Artifacts

Expected artifacts for each service:
- [ ] Docker image
- [ ] Application package
- [ ] Configuration files
- [ ] Health check script
- [ ] Documentation

#### Step 4: Test Service Images

```bash
# Test each service image
services=("auth-service" "ride-service" "payment-service" "loyalty-service" "subscription-service" "admin-service" "api-gateway")

for service in "${services[@]}"; do
    echo "Testing $service..."
    docker pull <registry>.azurecr.io/rideflow/$service:latest
    docker inspect <registry>.azurecr.io/rideflow/$service:latest
    echo "$service OK"
done
```

### Expected Results

- [ ] All services build successfully
- [ ] Each service creates Docker image
- [ ] Images pushed to registry
- [ ] Image tags correct
- [ ] No build warnings
- [ ] Build time reasonable

### Success Criteria

| Service | Build Status | Image Size | Build Time |
|---------|-------------|------------|------------|
| auth-service | Succeeded | < 500MB | < 5 min |
| ride-service | Succeeded | < 500MB | < 5 min |
| payment-service | Succeeded | < 500MB | < 5 min |
| loyalty-service | Succeeded | < 500MB | < 5 min |
| subscription-service | Succeeded | < 500MB | < 5 min |
| admin-service | Succeeded | < 500MB | < 5 min |
| api-gateway | Succeeded | < 500MB | < 5 min |

### Validation Checklist

- [ ] All service builds completed
- [ ] All Docker images created
- [ ] Images pushed to registry
- [ ] Image manifests valid
- [ ] No security vulnerabilities
- [ ] Documentation updated

---

## Test Scenario 3: Docker Image Build and Push

### Objective
Verify that Docker images are built correctly and pushed to Azure Container Registry with appropriate tags.

### Prerequisites
- [ ] Dockerfile exists for service
- [ ] ACR credentials configured
- [ ] Service connection to ACR working
- [ ] Build pipeline has Docker tasks

### Test Steps

#### Step 1: Build Docker Image

```yaml
# Pipeline configuration
trigger:
  branches:
    include:
    - develop
    - main

variables:
  dockerRegistryServiceConnection: 'ACR-Connection'
  imageRepository: 'rideflow/auth-service'
  containerRegistry: 'rideflowregistry.azurecr.io'
  dockerfilePath: '$(Build.SourcesDirectory)/backend/services/auth-service/Dockerfile'
  tag: '$(Build.BuildId)'

stages:
- stage: Build
  jobs:
  - job: BuildAndPush
    steps:
    - task: Docker@2
      displayName: Build and push image
      inputs:
        command: buildAndPush
        repository: $(imageRepository)
        dockerfile: $(dockerfilePath)
        containerRegistry: $(dockerRegistryServiceConnection)
        tags: |
          $(tag)
          latest
```

#### Step 2: Trigger Build

```powershell
# Trigger Docker build pipeline
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Docker-Build" -Branch "develop"
```

#### Step 3: Monitor Build Process

Watch for:
- [ ] Base image pull
- [ ] Layer caching
- [ ] COPY operations
- [ ] npm/pnpm install
- [ ] Build completion
- [ ] Image tagging
- [ ] Registry push

#### Step 4: Verify in Registry

```bash
# Login to ACR
az acr login --name rideflowregistry

# List images
az acr repository list --name rideflowregistry --output table

# Show tags
az acr repository show-tags --name rideflowregistry --repository rideflow/auth-service --output table

# Get image details
az acr repository show --name rideflowregistry --image rideflow/auth-service:latest
```

#### Step 5: Pull and Test Image

```bash
# Pull image
docker pull rideflowregistry.azurecr.io/rideflow/auth-service:latest

# Inspect image
docker inspect rideflowregistry.azurecr.io/rideflow/auth-service:latest

# Run container
docker run -d --name test-auth -p 3000:3000 rideflowregistry.azurecr.io/rideflow/auth-service:latest

# Check health
curl http://localhost:3000/health

# View logs
docker logs test-auth

# Cleanup
docker stop test-auth
docker rm test-auth
```

### Expected Results

- [ ] Image built successfully
- [ ] Image pushed to ACR
- [ ] Multiple tags applied (build ID, latest)
- [ ] Image size optimized
- [ ] Container starts successfully
- [ ] Health checks pass

### Success Criteria

| Metric | Expected Value |
|--------|---------------|
| Build Status | Succeeded |
| Image Size | < 500MB |
| Build Time | < 5 minutes |
| Push Time | < 2 minutes |
| Tag Count | >= 2 (latest, build-id) |
| Container Start | < 10 seconds |
| Health Check | Passing |

### Validation Checklist

- [ ] Docker build completed
- [ ] Image pushed to registry
- [ ] Tags applied correctly
- [ ] Image layers optimized
- [ ] No security vulnerabilities
- [ ] Container runs successfully
- [ ] Health endpoint responds
- [ ] Logs show normal startup

### Image Optimization Checks

```dockerfile
# Verify best practices
- [ ] Multi-stage build used
- [ ] Base image version pinned
- [ ] Layer caching optimized
- [ ] .dockerignore configured
- [ ] Non-root user configured
- [ ] Health check defined
```

---

## Test Scenario 4: Artifact Publishing

### Objective
Verify that build artifacts are published correctly and can be downloaded and used.

### Prerequisites
- [ ] Build pipeline creates artifacts
- [ ] Artifact staging directory configured
- [ ] Publish tasks configured

### Test Steps

#### Step 1: Configure Artifact Publishing

```yaml
steps:
- task: PublishBuildArtifacts@1
  displayName: 'Publish Build Artifacts'
  inputs:
    PathtoPublish: '$(Build.ArtifactStagingDirectory)'
    ArtifactName: 'drop'
    publishLocation: 'Container'

- task: PublishTestResults@2
  displayName: 'Publish Test Results'
  inputs:
    testResultsFormat: 'JUnit'
    testResultsFiles: '**/test-results.xml'
    mergeTestResults: true

- task: PublishCodeCoverageResults@1
  displayName: 'Publish Code Coverage'
  inputs:
    codeCoverageTool: 'Cobertura'
    summaryFileLocation: '$(Build.SourcesDirectory)/coverage/cobertura-coverage.xml'
```

#### Step 2: Trigger Build

```powershell
# Trigger build
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Build-Pipeline" -Branch "develop" -WaitForCompletion
```

#### Step 3: Verify Artifacts

```powershell
# List artifacts
az pipelines runs artifact list --run-id <run-id> --organization https://dev.azure.com/citadelcloudmanagement --project RideHailing

# Download artifacts
az pipelines runs artifact download --run-id <run-id> --artifact-name drop --path ./artifacts
```

#### Step 4: Validate Artifact Contents

```powershell
# Navigate to artifacts
cd ./artifacts

# Check structure
tree /F

# Expected contents:
# - Application packages
# - Configuration files
# - Documentation
# - Deployment scripts
# - Test results
# - Coverage reports
```

#### Step 5: Test Artifact Usage

```bash
# Extract and test package
unzip package.zip
cd package

# Run application
npm start

# Or test deployment package
./deploy.sh --test
```

### Expected Results

- [ ] Artifacts published successfully
- [ ] All expected files present
- [ ] Artifacts downloadable
- [ ] Package structure correct
- [ ] Test results published
- [ ] Coverage reports available

### Artifact Types to Verify

1. **Build Artifacts**
   - [ ] Compiled code
   - [ ] Dependencies
   - [ ] Static assets
   - [ ] Configuration files

2. **Test Artifacts**
   - [ ] Test results (XML/JSON)
   - [ ] Code coverage reports
   - [ ] Performance test results
   - [ ] Test logs

3. **Documentation Artifacts**
   - [ ] API documentation
   - [ ] README files
   - [ ] Deployment guides
   - [ ] Release notes

4. **Deployment Artifacts**
   - [ ] Docker images metadata
   - [ ] Kubernetes manifests
   - [ ] Helm charts
   - [ ] Deployment scripts

### Success Criteria

| Artifact Type | Status | Size | Download Time |
|--------------|--------|------|---------------|
| Build Package | Published | < 100MB | < 1 min |
| Test Results | Published | < 10MB | < 10 sec |
| Coverage Reports | Published | < 5MB | < 10 sec |
| Documentation | Published | < 20MB | < 30 sec |

### Validation Checklist

- [ ] All artifacts published
- [ ] Artifact names correct
- [ ] Artifact sizes reasonable
- [ ] Download successful
- [ ] Contents validated
- [ ] No corrupted files
- [ ] Retention policy applied

---

## Test Scenario 5: Multi-Stage Deployment

### Objective
Validate that the deployment pipeline successfully deploys to development, staging, and production environments sequentially.

### Prerequisites
- [ ] Three environments configured (Dev, Staging, Prod)
- [ ] Service connections for each environment
- [ ] Approval gates configured for production
- [ ] Rollback strategy defined

### Test Steps

#### Step 1: Configure Multi-Stage Pipeline

```yaml
trigger:
  branches:
    include:
    - main

stages:
- stage: Build
  jobs:
  - job: BuildApp
    steps:
    - script: npm run build
    - task: PublishBuildArtifacts@1

- stage: DeployDev
  dependsOn: Build
  condition: succeeded()
  jobs:
  - deployment: DeployToDev
    environment: 'Development'
    strategy:
      runOnce:
        deploy:
          steps:
          - script: echo "Deploying to Dev"

- stage: DeployStaging
  dependsOn: DeployDev
  condition: succeeded()
  jobs:
  - deployment: DeployToStaging
    environment: 'Staging'
    strategy:
      runOnce:
        deploy:
          steps:
          - script: echo "Deploying to Staging"

- stage: DeployProd
  dependsOn: DeployStaging
  condition: succeeded()
  jobs:
  - deployment: DeployToProd
    environment: 'Production'
    strategy:
      runOnce:
        deploy:
          steps:
          - script: echo "Deploying to Production"
```

#### Step 2: Trigger Deployment

```powershell
# Trigger deployment pipeline
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Deploy-Pipeline" -Branch "main"
```

#### Step 3: Monitor Each Stage

```powershell
# Monitor build
.\scripts\test-pipeline.ps1 -Action Monitor -BuildId <build-id>

# Watch for stage transitions
# - Build → Dev → Staging → Production
```

#### Step 4: Approve Production Deployment

When pipeline reaches production approval:
1. Review deployment to staging
2. Check staging environment health
3. Run smoke tests on staging
4. Approve production deployment in Azure DevOps UI

#### Step 5: Validate Each Environment

**Development Environment:**
```bash
curl https://dev.rideflow.com/health
kubectl get pods -n rideflow-dev
kubectl logs -n rideflow-dev <pod-name>
```

**Staging Environment:**
```bash
curl https://staging.rideflow.com/health
kubectl get pods -n rideflow-staging
kubectl logs -n rideflow-staging <pod-name>
```

**Production Environment:**
```bash
curl https://rideflow.com/health
kubectl get pods -n rideflow-prod
kubectl logs -n rideflow-prod <pod-name>
```

### Expected Results

- [ ] Build stage completes successfully
- [ ] Dev deployment successful
- [ ] Staging deployment successful
- [ ] Production approval requested
- [ ] Production deployment successful
- [ ] All environments healthy

### Success Criteria

| Stage | Status | Duration | Health Check |
|-------|--------|----------|--------------|
| Build | Succeeded | < 10 min | N/A |
| Deploy Dev | Succeeded | < 5 min | Passing |
| Deploy Staging | Succeeded | < 5 min | Passing |
| Deploy Prod | Succeeded | < 5 min | Passing |

### Validation Checklist

- [ ] All stages executed in order
- [ ] No stage skipped
- [ ] Approvals working
- [ ] Each environment deployed correctly
- [ ] Applications running
- [ ] Health checks passing
- [ ] Monitoring active
- [ ] Logs flowing

---

## Test Scenario 6: Pull Request Validation

### Objective
Verify that PR builds validate code quality before allowing merge.

### Prerequisites
- [ ] PR validation policy enabled
- [ ] PR build pipeline configured
- [ ] Branch protection rules set

### Test Steps

#### Step 1: Create Pull Request

```bash
# Create feature branch
git checkout -b feature/test-pr-validation
git push origin feature/test-pr-validation

# Create PR via Azure DevOps UI or CLI
az repos pr create --source-branch feature/test-pr-validation --target-branch develop --title "Test PR Validation" --description "Testing PR build validation"
```

#### Step 2: Verify Build Triggers

Pipeline should automatically trigger:
- [ ] Build on PR creation
- [ ] Build on PR update
- [ ] Build status visible in PR

#### Step 3: Monitor PR Build

```powershell
# Find PR build
az pipelines runs list --branch refs/pull/<pr-number>/merge

# Monitor build
.\scripts\test-pipeline.ps1 -Action Monitor -BuildId <build-id>
```

#### Step 4: Validate PR Checks

PR should show:
- [ ] Build status (pending/success/failed)
- [ ] Test results
- [ ] Code coverage
- [ ] Code quality metrics
- [ ] Security scan results

#### Step 5: Test Merge Block

If build fails:
- [ ] Merge button disabled
- [ ] Clear error message shown
- [ ] Reviewer cannot override (if configured)

### Expected Results

- [ ] PR build triggered automatically
- [ ] Build completes successfully
- [ ] All checks pass
- [ ] PR can be merged
- [ ] Comments added with build status

### Success Criteria

| Check | Status |
|-------|--------|
| Build | Succeeded |
| Unit Tests | Passed |
| Code Coverage | >= 80% |
| Linting | No errors |
| Security Scan | No critical issues |
| Merge | Allowed |

---

## Test Scenario 7: Security Scanning

### Objective
Validate that security scans run and identify vulnerabilities.

### Prerequisites
- [ ] Security scanning tools configured
- [ ] Vulnerability database updated
- [ ] Scan policies defined

### Test Steps

#### Step 1: Configure Security Scans

```yaml
- task: DependencyCheck@2
  displayName: 'OWASP Dependency Check'
  inputs:
    projectName: 'RideFlow'
    scanPath: '$(Build.SourcesDirectory)'
    format: 'HTML'

- task: ContainerScan@0
  displayName: 'Docker Image Scan'
  inputs:
    image: '$(containerRegistry)/$(imageRepository):$(tag)'
    severity: 'HIGH,CRITICAL'
```

#### Step 2: Run Security Scan

```powershell
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Security-Scan" -WaitForCompletion
```

#### Step 3: Review Scan Results

- [ ] Vulnerability count
- [ ] Severity levels
- [ ] Affected packages
- [ ] Remediation suggestions

### Expected Results

- [ ] Scans complete successfully
- [ ] Results published
- [ ] Critical issues identified
- [ ] Reports generated

---

## Test Scenario 8: Performance Testing

### Objective
Validate that performance tests run and applications meet performance criteria.

### Prerequisites
- [ ] Performance test scripts created
- [ ] Test environment available
- [ ] Performance baselines defined

### Test Steps

#### Step 1: Configure Performance Tests

```yaml
- task: ArtifactoryToolsInstaller@1
- script: |
    npm install -g artillery
    artillery run performance-tests.yml
  displayName: 'Run Performance Tests'
```

#### Step 2: Run Tests

```powershell
.\scripts\test-pipeline.ps1 -Action Trigger -PipelineName "Performance-Test" -WaitForCompletion
```

#### Step 3: Analyze Results

- [ ] Response times
- [ ] Throughput
- [ ] Error rates
- [ ] Resource usage

### Expected Results

- [ ] Tests complete
- [ ] All metrics within limits
- [ ] No performance regression
- [ ] Reports generated

---

## Test Execution Summary Template

After running scenarios, document results:

```markdown
## Test Execution Summary

**Date:** [Date]
**Tester:** [Name]
**Environment:** Development

### Scenarios Tested

| Scenario | Status | Duration | Notes |
|----------|--------|----------|-------|
| CI Pipeline | Passed | 8 min | All tests passed |
| Build Services | Passed | 15 min | All services built |
| Docker Build | Passed | 6 min | Images pushed successfully |
| Artifact Publish | Passed | 3 min | All artifacts published |
| Multi-Stage Deploy | Passed | 25 min | All environments healthy |
| PR Validation | Passed | 5 min | Merge checks working |
| Security Scan | Passed | 10 min | No critical issues |
| Performance Test | Passed | 12 min | Metrics within limits |

### Overall Status: SUCCESS

### Issues Found: None

### Recommendations:
1. Optimize Docker build caching
2. Add more integration tests
3. Improve test coverage for payment service
```

---

**Last Updated:** 2025-12-02
**Version:** 1.0.0
**Maintained by:** Azure DevOps Pipeline Testing Specialist
