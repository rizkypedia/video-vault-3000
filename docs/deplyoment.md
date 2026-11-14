# Local deployment to the Ubuntu mini PC

Run the application in Docker on the Ubuntu mini PC connected to the movie HDD.
Upload the source from the laptop using rsync over SSH, then build and start it
with the existing Dockerfile and Compose configuration.

## Prerequisites

- SSH access to the mini PC, preferably using an SSH key or SSH alias.
- rsync installed on both machines.
- Docker and the Docker Compose plugin on the mini PC, accessible to the SSH user.
- Enough disk space for image builds and temporary movie conversions.
- The HDD mounted at a stable absolute path, readable by the container's `node`
  user. Parent directories must allow directory traversal.

The Dockerfile already uses Node 25 and installs FFmpeg. No separate Node
installation is needed on the mini PC.

## Remote configuration

Use a stable absolute deployment directory, such as
`/home/youruser/video-vault-3000`. Keep using the same directory so Compose retains
its project identity and named volumes.

Create a `.env` file in that directory on the mini PC:

```dotenv
VIDEO_SOURCE=/mnt/movies
LAN_BIND_IP=192.168.1.100
```

Replace these values with the HDD mount path and the mini PC's private LAN address.
Keep this file on the mini PC; uploads must preserve it.

The existing Compose configuration mounts movies read-only at `/media/videos` and
fails if the source directory does not exist. It publishes host port **8099** to
container port 3000. Without `LAN_BIND_IP`, it defaults to loopback access.

Restrict port 8099 to the LAN in the host firewall, verifying that the restriction
also applies to Docker-published ports. Do not forward it from the router or expose
it publicly. A local reverse proxy can provide HTTPS if desired.

## Deployment script requirements

Implement the workflow in `./deployment_local.sh` and add `/deployment_local.sh`
to `.gitignore`. This document specifies the intended script; it does not create it.

The script should perform these steps:

1. Define the SSH destination and absolute remote deployment directory. Resolve
   the local source relative to the script, quote paths, and validate configuration.
2. Check local rsync availability, SSH connectivity, remote rsync, Docker Compose,
   `flock`, and Docker permissions. Create the remote deployment directory if needed.
3. Acquire a remote deployment lock before uploading and hold it until verification
   finishes. Reject concurrent deployments clearly. Keep the lock outside the
   uploaded tree and release it on success or failure.
4. Upload with rsync over SSH, excluding:

   ```text
   .git/
   .next/
   node_modules/
   data/
   .env*
   *.tsbuildinfo
   deployment_local.sh
   ```

   Avoid `rsync --delete` initially to preserve remote-only configuration. Deleted
   source files can consequently remain remotely; review stale files or adopt
   separate release directories when needed.
5. Confirm the remote `.env` exists, validate Compose configuration with
   `docker compose config --quiet`, and verify that the HDD is mounted and readable.
   Do this before replacing the running container.
6. Preserve the current image under a rollback tag, then run `docker compose build`
   in the remote deployment directory. A build failure should leave the running
   container in place.
7. Start the built image from that directory:

   ```sh
   docker compose up -d --wait --wait-timeout 120
   ```

8. Verify an HTTP response on port 8099 before reporting success and displaying
   `http://<mini-pc-lan-ip>:8099`. Compose currently has no health check, so `--wait`
   alone only confirms the container is running.

Stop on failed commands and return a nonzero exit status with the failed stage.
For startup failures, show `docker compose ps` and recent
`docker compose logs --tail=100 vault` output. Do not print secrets from `.env`.

## Persistence and rollback

Preserve the existing named volumes: `vault-data` holds application state and
`vault-conversion` holds temporary conversions. Their actual names are scoped to
the Compose project. Never run `docker compose down -v` during deployment.

Keep the previous working image until startup and HTTP verification succeed. If
verification fails, restore the previous image using the same Compose project and
configuration, without rebuilding, then verify it again. Preserve the previous
Compose configuration too if deployment settings change. Report rollback failures
explicitly and preserve diagnostic logs. The first deployment has no previous
image to restore.

Back up application state before changes that may modify the database, using a
SQLite-safe backup or stopping the service while copying its data. An image
rollback does not undo database changes; restoring a compatible backup may be a
separate recovery step.

## First deployment verification

Open `http://<mini-pc-lan-ip>:8099` from the laptop, create the initial administrator
account, and run **Admin → Synchronize**. Confirm that the HDD library appears and
movie playback works. Later deployments must preserve the account and catalog
through the existing data volume.
