#!/usr/bin/env sh
# Build the image and push it to Docker Hub with two tags: latest and the git short sha.
# Usage: IMAGE=edwardgordin/practice-italian ./scripts/release.sh   (docker login first)
set -eu
IMAGE="${IMAGE:-edwardgordin/practice-italian}"
PLATFORM="${PLATFORM:-linux/amd64}"
SHA="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ]; then
  echo "Uncommitted changes - commit first so the tag $SHA matches the code." >&2
  exit 1
fi
docker buildx build --platform "$PLATFORM" -t "$IMAGE:$SHA" -t "$IMAGE:latest" --push .
echo "Pushed $IMAGE:$SHA and $IMAGE:latest"
