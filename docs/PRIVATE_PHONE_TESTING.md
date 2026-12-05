# Private phone-testing preparation

This setup stays private. No tunnel, public endpoint, certificate, account, relay or paid service has been created. The current `.env` and loopback-only listeners are preserved.

## Check without publishing

```sh
npm run build
npm run phone:check
```

The check reads built app assets and private local readiness. It reports whether TURN settings exist without printing credentials. An optional `RESQ_PHONE_ORIGIN` lets it validate a prospective HTTPS origin without using that remote address or changing configuration.

## Once a trusted phone address is available

The app must be reachable through HTTPS trusted by both phones. The address must route the website, `/api` and `/api/socket.io` WebSocket traffic to the same installation. Configuring a reachable address or public access is a separate future step; it has not been performed here. A bare LAN HTTP address does not provide the secure browser context required for phone GPS, camera and microphone access.

After choosing and approving that access arrangement, stop the existing supervisor. In a terminal, use the exact HTTPS origin supplied by that arrangement:

```sh
RESQ_PHONE_ORIGIN=https://your-chosen-host.example npm run phone:preview
```

Replace the example origin; it is not a working endpoint. This command only starts the normal built product on loopback. It does not create a tunnel, bind to the LAN, install certificates, configure DNS or make the address reachable. It temporarily passes that canonical origin to authentication and an exact Vite hostname allowance. No wildcard host allowance is used. It refuses missing, non-HTTPS, credential-bearing, path-bearing and wildcard addresses before starting any service. Existing port checks prevent a second supervisor from reusing occupied ports.

All participants should use the chosen canonical HTTPS address and sign in there. Sessions remain scoped to their origin; localhost sessions do not transfer to another hostname. Stop that supervisor and run `npm run preview:product` to return to the existing local configuration. Persistent database contents remain intact.

## Two-phone acceptance check

1. Sign in as the actual crew on one phone and the assigned receiving hospital on the other. Use a consented test request and actual test-team resources.
2. Open **Video consultation** on both devices, select the same assigned request and join. Grant permissions yourself.
3. Confirm that each participant can hear and see the other. Check incoming audio/video indicators; a connected label alone does not prove media delivery.
4. Test mute, pause camera, microphone-only joining, leave/rejoin and shared end. Confirm capture indicators disappear after leaving or ending.
5. Repeat across different networks. If direct media fails, configure and test a reachable TURN relay. Free coturn software is supported, but no relay is currently provisioned and free hosting is not guaranteed.
6. Check SOS and crew GPS independently. Record the actual timestamp and accuracy of a fresh fix; a media call does not prove GPS works.

Keep patient information out of tests and remove only test records. No successful two-phone test has been claimed.
