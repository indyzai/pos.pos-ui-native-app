# Podman targets for the browser versions of the Expo apps. `make up`: static web exports on
# http://localhost:9205 (POS) and :9206 (admin). `make dev`: one Expo web dev server container for
# both, with the source mounted (live reload), on the same ports. Phone builds use Expo/EAS, or
# `make ios-device` for an iPhone on USB (docs/ios-device.md).
# Both need the vendor/pos-ui-shared submodule; `make submodules` fetches it.
COMPOSE ?= podman compose
INFRA_DIR ?= $(firstword $(wildcard ../../indyzai.infra ../indyzai.infra) ../../indyzai.infra)
-include $(INFRA_DIR)/.env
export PUBLIC_HOST HOST_BIND GATEWAY_DOMAIN
HOST := $(or $(PUBLIC_HOST),localhost)
.PHONY: submodules up dev down logs ps ios-setup ios-check ios-device ios-device-pos ios-device-admin ios-build ios-install
submodules:
	git -c url."git@github.com:".insteadOf="https://github.com/" submodule update --init --recursive
up: submodules
	-@podman stop -i pos-native-web-dev >/dev/null 2>&1
	$(COMPOSE) up -d --build --force-recreate pos-web admin-web
	@echo "pos-mobile-web on http://$(HOST):$(or $(POS_MOBILE_WEB_PORT),9205), admin-mobile-web on http://$(HOST):$(or $(ADMIN_MOBILE_WEB_PORT),9206)"
dev: submodules
	-@podman stop -i pos-mobile-web admin-mobile-web >/dev/null 2>&1
	$(COMPOSE) --profile dev up -d --force-recreate dev
	@echo "Expo web dev servers on http://$(HOST):9205 (POS) and :9206 (admin) (first start installs packages; make logs)"
down:
	$(COMPOSE) --profile dev down
logs:
	podman logs --tail 100 -f $$(podman ps --format '{{.Names}}' --filter name='^(pos-native-web-dev|pos-mobile-web)$$' | head -1)
ps:
	podman ps -a --filter name='^(pos-mobile-web|admin-mobile-web|pos-native-web-dev)$$' --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
# iPhone over USB (macOS + Xcode). Optional: IOS_TEAM_ID, IOS_DEVICE, IOS_SKIP_PREPARE=1.
ios-setup:
	./scripts/ios-device.sh setup
ios-check:
	./scripts/ios-device.sh check
ios-device:
	./scripts/ios-device.sh all
ios-device-pos:
	./scripts/ios-device.sh all pos
ios-device-admin:
	./scripts/ios-device.sh all admin
ios-build:
	./scripts/ios-device.sh build
ios-install:
	./scripts/ios-device.sh install
