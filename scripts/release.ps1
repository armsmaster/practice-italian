# Build the image and push it to Docker Hub with two tags: latest and the git short sha.
# Usage (PowerShell, after `docker login`):  ./scripts/release.ps1 [-Image edwardgordin/practice-italian]
param(
  [string]$Image = $(if ($env:IMAGE) { $env:IMAGE } else { "edwardgordin/practice-italian" }),
  [string]$Platform = "linux/amd64"
)
$ErrorActionPreference = "Stop"
$sha = (git rev-parse --short HEAD).Trim()
if (git status --porcelain) { throw "Uncommitted changes - commit first so the tag $sha matches the code." }
docker buildx build --platform $Platform -t "${Image}:$sha" -t "${Image}:latest" --push .
if ($LASTEXITCODE -ne 0) { throw "docker buildx build failed" }
Write-Host "Pushed ${Image}:$sha and ${Image}:latest"
