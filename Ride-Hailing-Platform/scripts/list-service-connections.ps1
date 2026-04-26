$org = "citadelcloudmanagement"
$project = "RideHailing"
$pat = $env:AZURE_DEVOPS_PAT

$encodedPat = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes(":$pat"))
$headers = @{
    "Authorization" = "Basic $encodedPat"
    "Content-Type" = "application/json"
}

$url = "https://dev.azure.com/$org/$project/_apis/serviceendpoint/endpoints?api-version=7.1-preview.4"
$response = Invoke-RestMethod -Uri $url -Method Get -Headers $headers

Write-Host "Service Connections in $project project:" -ForegroundColor Cyan
Write-Host ""
$response.value | Select-Object id, name, type, isReady, description | Format-Table -AutoSize
