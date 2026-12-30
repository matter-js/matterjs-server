# Custom Clusters

This package contains definitions for vendor-specific (custom) Matter clusters that are not part of the official Matter specification.
The OHF community provides the content of these clusters on a best effort basis. There is no guarantee that the definitions are validated or approved by the respective vendors.

## Overview

Custom clusters are used by device manufacturers to expose proprietary functionality. This package provides TypeScript definitions that allow the matter.js server to decode and work with these clusters.

## Supported Clusters

| Cluster                             | ID         | Vendor                     | Description                                |
|-------------------------------------|------------|----------------------------|--------------------------------------------|
| `AqaraAmbientSensingConfigurationCluster` | 0x115ffc0a | Aqara (0x115f/4447) | Occupancy Sensor leader: installation, zones, AI and fall configuration |
| `AqaraAmbientSensingUnionCluster`   | 0x115ffc0b | Aqara (0x115f/4447) | Leader aggregate and per-zone child sensing (count, motion, deltas) |
| `AqaraOccupantLocationCluster`      | 0x115ffc0c | Aqara (0x115f/4447) | Leader target locations; child endpoints report zone-scoped state |
| `AqaraLightingCluster`              | 0x115ffc0f | Aqara (0x115f/4447) | Lighting effects, brightness limits, music sync, LED grid and installation configuration |
| `EveCluster`                        | 0x130afc01 | Eve (0x130a/4874)          | Energy monitoring, weather, motion sensors |
| `InovelliCluster`                   | 0x122ffc31 | Inovelli (0x122f/4961)     | LED indicator controls                     |
| `NeoCluster`                        | 0x125dfc11 | Neo (0x125d/4991)          | Power metering                             |
| `HeimanCluster`                     | 0x120bfc01 | Heiman (0x120b/4619)       | Legacy cluster: sensor states, alarms, siren |
| `HeimanTemperatureHumidityCluster`  | 0x120bfe90 | Heiman (0x120b/4619)       | Offsets, dew point, heat index, VPD, thresholds |
| `HeimanSmokeCoCluster`              | 0x120bfe91 | Heiman (0x120b/4619)       | Smoke sensor raw value and particle type   |
| `HeimanVisualIndicatorCluster`      | 0x120bfe92 | Heiman (0x120b/4619)       | Indicator light switch and brightness      |
| `HeimanSoundCluster`                | 0x120bfe93 | Heiman (0x120b/4619)       | Volume, siren and mute                     |
| `HeimanSystemSettingsCluster`       | 0x120bfeff | Heiman (0x120b/4619)       | Do Not Disturb, diagnostics, child device joining |
| `IkeaValveCalibrationCluster`       | 0x117cfc01 | IKEA (0x117c/4476)         | Thermostat valve calibration               |
| `ThirdRealityMeteringCluster`       | 0x130dfc02 | ThirdReality (0x130d/4877) | Power metering                             |
| `ThirdRealityElectricalPowerResetCluster` | 0x1407fc21 | ThirdReality (0x1407/5127) | Smart Plug PW10: reset the imported energy counters |
| `ThirdRealityProtectSwitchCluster`  | 0x1407fc22 | ThirdReality (0x1407/5127) | Smart Plug PW10: overload protection       |
| `ThirdRealityTimerZoneCluster`      | 0x1407fc05 | ThirdReality (0x1407/5127) | Smart Timer Light TL2: time zone, network time and DST |
| `ThirdRealityRadarSensitivityCluster` | 0x1407fc06 | ThirdReality (0x1407/5127) | Smart Timer Light TL2: radar sensitivity settings |
| `ThirdRealityTimerCluster`          | 0x1407fc07 | ThirdReality (0x1407/5127) | Smart Timer Light TL2: countdown timer     |
| `WagoCluster`                       | 0x1534fc00 | WAGO (0x1534/5428)         | Relay switch input configuration           |
| `YeelightBasicCluster`              | 0x1312fc00 | Yeelight (0x1312/4882)     | Cube Lite product and software version     |
| `YeelightBasicConfigCluster`        | 0x1312fc01 | Yeelight (0x1312/4882)     | Cube Lite LAN control, microphone music modes |
| `YeelightCubeControlCluster`        | 0x1312fc02 | Yeelight (0x1312/4882)     | Cube Lite display direction                |
| `YeelightEnhancedColorEffectConfigV2Cluster` | 0x1312fc05 | Yeelight (0x1312/4882) | Cube Lite effects, drawings, playlist, GIF upload |
| `YeelightOverTheAirCluster`         | 0x1312fc11 | Yeelight (0x1312/4882)     | Cube Lite firmware update state            |
| `ZimiSenoaCluster`                  | 0x1522fc00 | Zimi (0x1522/5410)         | Smarter Switch and Power Point button colors, brightness and proximity |
| `ZimiSwitchCluster`                 | 0x1522fc01 | Zimi (0x1522/5410)         | Per-output child lock, auto-off and button colors |
| `DraftElectricalMeasurementCluster` | 0x00000b04 | Various                    | Draft Matter 1.0 electrical measurement    |

`effectData` on `AqaraLightingCluster` is an octet string. Its byte layout is
[aqara-lighting-effect-data.md](docs/aqara-lighting-effect-data.md).

FP400 firmware before 1.2.0.6 answers reads, writes and commands on its clusters with `UnsupportedAttribute` unless the
controller's fabric uses a vendor id the device trusts (the test vendor id 0xfff1 works, 0x134b does not). Firmware
1.2.0.6, planned for release by the end of November 2026, removes this restriction.

## Adding a New Custom Cluster

### Basic Structure

Create a new file in `src/clusters/` (e.g., `myvendor.ts`):

```typescript
import { attribute, cluster, uint32, single, bool, int32 } from "@matter/main/model";

@cluster(0xVENDORCLUSTERID)
export class MyVendorCluster {
    @attribute(0xATTRIBUTEID1, uint32)
    myAttribute?: number;

    @attribute(0xATTRIBUTEID2, single)
    myFloatAttribute?: number;

    @attribute(0xATTRIBUTEID3, bool)
    myBoolAttribute?: boolean;
}
```

### Export the Cluster

Add an export to `src/clusters/index.ts`:

```typescript
export * from "./myvendor.js";
```

### Data Types

TypeScript supports some variants of `int*` and `uint*` types. Please choose the one that matches your use case and the maximum possible value. If not known, and the usecase might imply higher values, it is safe to use 64bit precision for both signed and unsigned types.

### Available Type Imports

```typescript
import {
    // Integer types
    int8,       // Signed 8-bit integer, JavaScript datatype: `number`
    int16,      // Signed 16-bit integer, JavaScript datatype: `number`
    int32,      // Signed 32-bit integer, JavaScript datatype: `number`
    int64,      // Signed 64-bit integer, JavaScript datatype: `number | bigint`
    uint8,      // Unsigned 8-bit integer, JavaScript datatype: `number`
    uint16,     // Unsigned 16-bit integer, JavaScript datatype: `number`
    uint32,     // Unsigned 32-bit integer, JavaScript datatype: `number`
    uint64,     // Unsigned 64-bit integer, JavaScript datatype: `number | bigint`

    // Floating point
    single,     // 32-bit float (float32), JavaScript datatype: `number`
    double,     // 64-bit float (float64), JavaScript datatype: `number`

    // Other types
    bool,       // Boolean, JavaScript datatype: `boolean`
    string,     // UTF-8 string, JavaScript datatype: `string`
    octstr,     // Octet string (binary data), JavaScript (matter.js) datatype: `Bytes`
} from "@matter/main/model";
```

### How to provide the IDs

Please provide all Ids for clusters or attributes as lowercase Hexadecimal values.

```typescript
// Good
@cluster(0x130afc01)
@attribute(0x130a0006, int32)
```

### Further Annotation options
The annotations also support the following options:
* `mandatory`: Use this to declare an attribute as mandatory. Should mostly not be relevant. By default, all attributes are created optional
* `nullable`: Use this to specify if the attribute is nullable which makes "null" a valid value.
* `listOf(datatype)`: Use this to declare an attribute to be an array of the given datatype.

More advanced modifier or own datatype definitions can be added on request. Contact us.

## Extending Standard Clusters

Some vendors do not define an entirely new cluster but instead add manufacturer-specific attributes to a standard Matter cluster, using vendor-prefixed attribute IDs (vendor ID in the upper 16 bits of the attribute ID).

| Extended cluster | Attribute IDs              | Vendor                 | Description                                              |
|------------------|----------------------------|------------------------|----------------------------------------------------------|
| Thermostat       | 0x13490002–0x13490013      | Apple (0x1349/4937)    | Apple Home Adaptive Temperature state and options        |
| Window Covering  | 0x15340001–0x15340005      | WAGO (0x1534/5428)     | Travel times, slat rotation time, manual mode and blind type of the WAGO Home Blind Control |

Such extensions are defined in `src/extensions/` using the `clusterExtension()` helper, which adds the attributes to the standard cluster in the matter.js model. One file per extended cluster, named after that cluster, holds the attributes of all vendors, so that colliding attribute IDs or names are visible in one place:

```typescript
import { WindowCovering } from "@matter/main/clusters/window-covering";
import { clusterExtension } from "./extension.js";

clusterExtension(WindowCovering.id, [
    {
        id: 0x15340001,
        name: "MyVendorTravelTime",
        type: "uint32",
        access: "RW VM",
        details: "Description of the attribute.",
    },
]);
```

Conformance is not declared: extension attributes are always optional (`O`).

Prefix attribute names with the vendor name to avoid collisions with standard attributes. New cluster files must be imported from `src/extensions/index.ts`.

### Apple Adaptive Temperature (Thermostat)

Apple has not published these attributes. The definitions follow a community write-up, and the parts below were
confirmed against a tested thermostat driven live from Apple Home. Attributes still named or described as
unconfirmed in `src/extensions/thermostat.ts` are best guesses.

| Apple Home setting                            | Attribute                                      | Observed values                                                                                                  |
|-----------------------------------------------|------------------------------------------------|------------------------------------------------------------------------------------------------------------------|
| Adaptive Temperature on/off                   | `AppleAdaptiveTemperatureEnabled` (0x13490002) | `true` while on                                                                                                  |
| "Change thermostat mode"                      | `AppleAllowSystemModeChange` (0x13490012)      | `true` while on                                                                                                  |
| "Arrival prediction"                          | `AppleArrivalPredictionDisabled` (0x13490013)  | `true` while **off** (inverted)                                                                                  |
| Sleep mode                                    | `ApplePresetParticipationList` (0x13490010)    | `enabled` field of the Sleep preset's entry                                                                      |
| Extended away                                 | `ApplePresetParticipationList` (0x13490010)    | `enabled` field of the Vacation preset's entry                                                                   |
| Extended away: heat only / cool only          | `ApplePresetParticipationList` (0x13490010)    | `systemMode` field of the Vacation preset's entry: `1` automatic, `4` heat only, `3` cool only, as in SystemMode |
| Manual hold (setpoint, preset or mode change) | `AppleManualHoldState` (0x1349000C)            | `2` while TemperatureSetpointHold is on, else `null`                                                             |
| Home / Away / Extended away temperatures      | standard `Presets` (0x0050)                    | not an Apple attribute                                                                                           |
| "When" (presence in a room)                   | none                                           | kept by the Apple home hub, not written to the device                                                            |

`AppleLastPresetChangeReason` (0x1349000F) is not an Apple Home setting: it is the nullable reason code of the last
preset change, and the next Apple event 0x13490000, which reports a preset change, carries the same value in field 0.
Values `1`, `3` and `5` were observed; their meanings are unconfirmed.

Turning Adaptive Temperature off also sets `AppleScheduledPresetHandle` (0x13490009) and
`AppleScheduledPresetHoldExpiry` (0x1349000B) to `null`. Turning it back on cancels a manual hold. The expiry of a
timed manual hold is in the standard `SetpointHoldExpiryTimestamp` (0x0052), not in `AppleManualHoldState`; it
stays `null` during an indefinite hold.

## Registration

Clusters defined in this package are automatically registered when the package is imported. The `register.ts` module handles registration with the Matter.js model system.

## Building

```bash
npm run build
```

This compiles the TypeScript definitions to JavaScript in the `dist/` directory.

**Generate cluster descriptions**

Cluster description files for these custom clusters are generated by a separate package (for example, the dashboard package that contains the `scripts/generate-descriptions.ts` script), not from this directory.

From that package, run:
```bash
npm run generate
```
