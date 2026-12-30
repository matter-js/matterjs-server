# Matter certifications

The Open Home Foundation Matter Server is certified by the [Connectivity Standards Alliance](https://csa-iot.org/) (CSA) as a Matter software component.

Starting with server version 1.6.2, we certify every version that is officially released to Home Assistant. Beta versions are not officially certified, but they are still fully tested and verified.

Each certificate ID below links to the CSA listing, which also offers the compliance document for download.

## Certified versions

The newest certification is listed first. The Matter version and the server version are numbered independently: "Matter 1.6.1" is the version of the Matter specification, not server version 1.6.1.

| Server version | matter.js version                                                     | Matter version | Certified on | Certificate ID                                                                               |
| -------------- | --------------------------------------------------------------------- | -------------- | ------------ | -------------------------------------------------------------------------------------------- |
| 1.6.2          | [0.18.2](https://github.com/matter-js/matter.js/releases/tag/v0.18.2) | 1.6.1          | 2026-12-28   | [CSA26058SWC60296-M2](https://csa-iot.org/csa_product/open-home-foundation-matter-server-3/) |
| 1.5.1          | [0.18.0](https://github.com/matter-js/matter.js/releases/tag/v0.18.0) | 1.6.1          | 2026-12-16   | [CSA26057SWC60295-M2](https://csa-iot.org/csa_product/open-home-foundation-matter-server/)   |

## Legacy: Python Matter Server

The [Python Matter Server](https://github.com/matter-js/python-matter-server) is the predecessor of this server and has its own version numbers. See the [migration guide](docs/migration.md) for the move to this server.

| Server version | Home Assistant app version | Matter version | Certified on | Certificate ID                                                                               |
| -------------- | -------------------------- | -------------- | ------------ | -------------------------------------------------------------------------------------------- |
| 6.4.0          | 6.4.1                      | 1.3            | 2024-12-05   | [CSA24059SWC60176-M2](https://csa-iot.org/csa_product/open-home-foundation-matter-server-2/) |

The CSA listing shows 6.4.1, the version of the Home Assistant app that contained server version 6.4.0.

## Related documentation

- [Certification tests](cert/README.md): how to run the matter.js controller certification suite against this server
- [Changelog](CHANGELOG.md): changes in each server version
