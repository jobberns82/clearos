#!/bin/sh
# Bouwt dist/clearos_<versie>_all.deb
set -eu
cd "$(dirname "$0")"
VERSION=$(cat VERSIE)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/usr/lib/clearos"
mkdir -p "$APP" "$WORK/DEBIAN" "$WORK/usr/lib/systemd/system" "$WORK/etc/pam.d" dist
cp -r clearos web packaging VERSIE "$APP/"
find "$APP" -name __pycache__ -prune -exec rm -rf {} +
cp packaging/clearos.service "$WORK/usr/lib/systemd/system/"
cp packaging/pam "$WORK/etc/pam.d/clearos"
sed "s/@VERSION@/$VERSION/" packaging/control > "$WORK/DEBIAN/control"
cp packaging/preinst packaging/postinst packaging/prerm packaging/postrm "$WORK/DEBIAN/"
echo /etc/pam.d/clearos > "$WORK/DEBIAN/conffiles"
chmod -R u=rwX,go=rX "$WORK"
chmod 755 "$WORK/DEBIAN/preinst" "$WORK/DEBIAN/postinst" "$WORK/DEBIAN/prerm" "$WORK/DEBIAN/postrm" "$APP/packaging/update.sh"
dpkg-deb --root-owner-group --build "$WORK" "dist/clearos_${VERSION}_all.deb"
