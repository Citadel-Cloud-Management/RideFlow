Add-Type -AssemblyName System.Web

$org = "citadelcloudmanagement"
$project = "RideHailing"
$pat = $env:AZURE_DEVOPS_PAT
if (-not $pat) { throw "AZURE_DEVOPS_PAT environment variable is required" }

$encodedPat = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$pat"))
$headers = @{
    "Authorization" = "Basic $encodedPat"
    "Content-Type" = "application/json"
}

$projectEncoded = [System.Web.HttpUtility]::UrlEncode($project)
$url = "https://dev.azure.com/$org/_apis/projects/$projectEncoded`?api-version=7.1"
$projectInfo = Invoke-RestMethod -Uri $url -Method Get -Headers $headers
Write-Output $projectInfo.id
