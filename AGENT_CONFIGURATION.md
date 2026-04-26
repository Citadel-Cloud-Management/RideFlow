# Azure DevOps Agent Configuration Guide

## Overview

This guide explains how to configure Azure Pipelines agents for the RideHailing project in the citadelcloudmanagement organization.

## Table of Contents

1. [Understanding Agent Types](#understanding-agent-types)
2. [Enabling Microsoft-hosted Agents](#enabling-microsoft-hosted-agents)
3. [Requesting Free Tier Parallelism](#requesting-free-tier-parallelism)
4. [Setting Up Self-hosted Agents](#setting-up-self-hosted-agents)
5. [Troubleshooting Agent Issues](#troubleshooting-agent-issues)
6. [Best Practices](#best-practices)

---

## Understanding Agent Types

Azure Pipelines supports two types of agents:

### Microsoft-hosted Agents
- Maintained by Microsoft
- Pre-configured with common tools
- No maintenance required
- Pay-per-use or free tier available
- Fresh VM for each job
- Available images: Windows, Ubuntu, macOS

### Self-hosted Agents
- You install and maintain
- Can be Windows, Linux, or macOS
- Full control over configuration
- Can access on-premises resources
- Reusable across jobs
- No time limits

---

## Enabling Microsoft-hosted Agents

### Step 1: Check Current Status

Run the configuration check script:

```powershell
cd C:/Users/kogun/OneDrive/Documents/RideFlow
./scripts/configure-agents.ps1
```

### Step 2: Enable in Organization Settings

1. Navigate to your organization: https://dev.azure.com/citadelcloudmanagement
2. Click on "Organization Settings" (bottom left)
3. Under "Pipelines", select "Settings"
4. Ensure "Disable creation of classic build pipelines" is OFF
5. Ensure "Disable creation of classic release pipelines" is OFF
6. Check "Enable access to Microsoft-hosted agents"

### Step 3: Enable in Project Settings

1. Navigate to your project: https://dev.azure.com/citadelcloudmanagement/RideHailing
2. Click on "Project Settings" (bottom left)
3. Under "Pipelines", select "Agent pools"
4. Click "Add pool"
5. Select "Azure Pipelines" (Microsoft-hosted)
6. Check "Grant access permission to all pipelines"
7. Click "Create"

---

## Requesting Free Tier Parallelism

### Why You Need Parallelism

Azure DevOps requires parallelism grants to run pipeline jobs. New organizations don't automatically get free parallelism.

### Free Tier Includes
- 1 free Microsoft-hosted parallel job (1,800 minutes/month for public projects)
- 1 free self-hosted parallel job (unlimited minutes)

### How to Request Free Parallelism

#### Method 1: Online Form (Recommended)

1. Visit: https://aka.ms/azpipelines-parallelism-request
2. Fill out the form with:
   - Organization: citadelcloudmanagement
   - Project: RideHailing
   - Explain your use case (open source, learning, etc.)
3. Submit and wait for approval (usually 2-3 business days)

#### Method 2: Contact Support

1. Go to: https://azure.microsoft.com/support/devops/
2. Create a support ticket
3. Request free tier parallelism
4. Provide organization and project details

### After Approval

Once approved, verify parallelism:

```powershell
./scripts/configure-agents.ps1
```

Look for "Parallelism Settings" section showing available jobs.

---

## Setting Up Self-hosted Agents

Self-hosted agents are a great alternative if you can't get Microsoft-hosted parallelism.

### Prerequisites

- Windows, Linux, or macOS machine
- .NET runtime (version depends on agent)
- Internet connectivity
- Administrative access

### Installation Steps (Windows)

#### Step 1: Download Agent

1. Navigate to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/agentqueues
2. Click "New agent"
3. Select "Windows"
4. Download the agent package

#### Step 2: Extract and Configure

```powershell
# Create a directory for the agent
mkdir C:\agents
cd C:\agents

# Extract the downloaded agent
# (Download from Azure DevOps UI and place in C:\agents)
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory("$HOME\Downloads\vsts-agent-win-x64-*.zip", "$PWD")

# Configure the agent
.\config.cmd
```

#### Step 3: Answer Configuration Prompts

```
Server URL: https://dev.azure.com/citadelcloudmanagement
Authentication type: PAT
Personal Access Token: [Your PAT]
Agent pool: Default (or create new pool)
Agent name: [Your machine name or custom name]
Work folder: _work (default)
Run as service: Y
User account: NT AUTHORITY\SYSTEM (or your account)
```

#### Step 4: Start the Agent

The agent will start automatically as a service. To verify:

```powershell
# Check service status
Get-Service vstsagent*

# Or run interactively for testing
.\run.cmd
```

### Installation Steps (Linux/macOS)

```bash
# Create directory
mkdir ~/agents && cd ~/agents

# Download agent (get link from Azure DevOps)
wget https://vstsagentpackage.azureedge.net/agent/[version]/vsts-agent-linux-x64-[version].tar.gz

# Extract
tar zxvf vsts-agent-linux-x64-[version].tar.gz

# Configure
./config.sh

# Install as service
sudo ./svc.sh install

# Start service
sudo ./svc.sh start
```

### Agent Capabilities

After installation, verify agent capabilities:

1. Go to: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/agentqueues
2. Click on your agent pool
3. Click on the agent name
4. View "Capabilities" tab

Common capabilities to install:
- Node.js
- Python
- Docker
- Git
- .NET SDK
- Azure CLI

---

## Troubleshooting Agent Issues

### Issue 1: No agents available

**Symptoms:**
- Pipeline fails with "No agent found in pool"
- "No hosted parallelism available"

**Solutions:**
1. Check if Microsoft-hosted agents are enabled
2. Verify parallelism settings (run configure-agents.ps1)
3. Request free tier parallelism
4. Set up self-hosted agent

### Issue 2: Agent pool not found

**Symptoms:**
- Pipeline fails with "Pool not found: Azure Pipelines"

**Solutions:**
1. Add "Azure Pipelines" pool to your project
2. Grant pipeline access to the pool
3. Update azure-pipelines.yml to use correct pool name

### Issue 3: Parallelism limit reached

**Symptoms:**
- Job queued but not running
- "Waiting for an available agent"

**Solutions:**
1. Wait for current jobs to complete
2. Request additional parallelism
3. Cancel unnecessary jobs
4. Add more self-hosted agents

### Issue 4: Self-hosted agent offline

**Symptoms:**
- Agent shows as offline in agent pool

**Solutions:**
1. Check agent service status:
   ```powershell
   Get-Service vstsagent*
   ```
2. Restart agent service:
   ```powershell
   Restart-Service vstsagent*
   ```
3. Check agent logs:
   ```powershell
   Get-Content C:\agents\_diag\*.log -Tail 50
   ```
4. Verify network connectivity
5. Check PAT token expiration

### Issue 5: Agent capabilities missing

**Symptoms:**
- Job fails with "tool not found"
- Missing required software

**Solutions:**
1. Install required tools on agent machine
2. Restart agent service
3. Verify capabilities in Azure DevOps UI
4. Add capability manually if needed

### Issue 6: Permission errors

**Symptoms:**
- "Access denied" errors
- "Insufficient permissions"

**Solutions:**
1. Verify PAT token has correct scopes:
   - Agent Pools (read, manage)
   - Build (read and execute)
   - Code (read)
2. Check service account permissions (self-hosted)
3. Grant pipeline access to agent pool

---

## Best Practices

### 1. Agent Pool Management

- Create separate pools for different purposes (dev, prod, test)
- Use meaningful agent names
- Tag agents with capabilities
- Regular maintenance and updates

### 2. Security

- Use minimal PAT token scopes
- Rotate PAT tokens regularly
- Don't share PAT tokens
- Use separate service accounts for agents
- Limit network access for self-hosted agents

### 3. Performance

- Keep agents updated
- Monitor agent disk space
- Clean up work folders regularly
- Use agent job timeout settings
- Consider demand-based agents for scale

### 4. Cost Optimization

- Use self-hosted agents for long-running jobs
- Monitor parallelism usage
- Cancel unnecessary jobs promptly
- Use conditions to skip unnecessary steps

### 5. Maintenance

- Schedule regular updates
- Monitor agent health
- Keep capability documentation updated
- Test agents after major updates
- Have backup agents available

---

## Quick Reference

### Common Commands

```powershell
# Check agent configuration
./scripts/configure-agents.ps1

# View agent service status
Get-Service vstsagent*

# Restart agent service
Restart-Service vstsagent*

# View agent logs
Get-Content C:\agents\_diag\*.log -Tail 50

# Reconfigure agent
cd C:\agents
.\config.cmd remove
.\config.cmd
```

### Useful Links

- Azure Pipelines Documentation: https://docs.microsoft.com/azure/devops/pipelines/
- Agent Pool Management: https://dev.azure.com/citadelcloudmanagement/RideHailing/_settings/agentqueues
- Request Parallelism: https://aka.ms/azpipelines-parallelism-request
- Agent Download: https://github.com/microsoft/azure-pipelines-agent/releases
- PAT Token Management: https://dev.azure.com/citadelcloudmanagement/_usersSettings/tokens

### Support Contacts

- Azure DevOps Support: https://azure.microsoft.com/support/devops/
- Community Forum: https://developercommunity.visualstudio.com/spaces/21/index.html
- Stack Overflow: https://stackoverflow.com/questions/tagged/azure-devops

---

## Additional Resources

### Microsoft-hosted Agent Specifications

- **Windows Server 2022**: Latest Windows tools, Visual Studio 2022
- **Ubuntu 22.04**: Latest Linux tools, Docker support
- **macOS 12/13**: Xcode, iOS development tools

Full software list: https://docs.microsoft.com/azure/devops/pipelines/agents/hosted

### Agent Configuration Reference

See `azure-pipelines.yml` for pool configuration examples:

```yaml
pool:
  vmImage: 'ubuntu-latest'  # Microsoft-hosted
  # OR
  name: 'Default'  # Self-hosted pool name
```

### Monitoring and Alerts

Set up monitoring for:
- Agent availability
- Job queue times
- Failed jobs
- Parallelism usage
- Agent disk space

---

**Last Updated:** 2025-12-02
**Version:** 1.0
**Maintained By:** Azure DevOps Team
