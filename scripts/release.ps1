# Build the image and push it to Docker Hub with two tags: latest and the git short sha.
# Usage (PowerShell, after `docker login`):  ./scripts/release.ps1 [-Image edwardgordin/practice-italian]
param(
  [string]$Image = $(if ($env:IMAGE) { $env:IMAGE } else { "edwardgordin/practice-italian" }),
  [string]$Platform = "linux/amd64"
)
# docker writes build progress to stderr: judge success by exit codes, not by stderr output
$ErrorActionPreference = "Continue"
$sha = (git rev-parse --short HEAD).Trim()
if ($LASTEXITCODE -ne 0) { Write-Error "git rev-parse failed"; exit 1 }
if (git status --porcelain) { Write-Error "Uncommitted changes - commit first so the tag $sha matches the code."; exit 1 }
docker buildx build --platform $Platform -t "${Image}:$sha" -t "${Image}:latest" --push .
if ($LASTEXITCODE -ne 0) { Write-Error "docker buildx build failed (exit $LASTEXITCODE)"; exit $LASTEXITCODE }
Write-Host "Pushed ${Image}:$sha and ${Image}:latest"
