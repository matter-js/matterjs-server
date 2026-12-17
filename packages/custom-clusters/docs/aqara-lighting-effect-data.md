# Aqara Lighting EffectData

Byte layout of the `effectData` octet string on cluster `0x115ffc0f` (`AqaraLightingCluster`), cluster revision 10.

`ProtocolID` is `0x01` (LightingEffect). The protocol version in the header is 0. The server passes the bytes through. Clients encode and decode them.

## Overview

EffectData is a header followed by a CBOR payload:

- **Header**: at least 2 bytes. It carries the protocol id, the version, and control flags.
- **Payload**: CBOR (RFC 8949) describing the lighting effect. One light is a map. Several lights are an array of maps.

```
+------------------+-------+---------------+--------+---------+
| ProtocolVersion  | Flags | PayloadLength | CRC16  | Payload |
|    (1 byte)      |(1 byte)|  (opt 2B)   |(opt 2B)| (CBOR)  |
+------------------+-------+---------------+--------+---------+
     required       required    optional     optional  required
```

## Header

### Byte 0 — ProtocolVersion

Protocol id and version share one byte.

```
  7   6   5   4   3   2   1   0
+-------+---------------------------+
|Version|       ProtocolID          |
| 2 bit |         6 bit             |
+-------+---------------------------+
```

| Bits    | Name       | Range | Description                                      |
|---------|------------|-------|--------------------------------------------------|
| bit 0-5 | ProtocolID | 0-63  | Protocol identifier. `0x01` = LightingEffect.    |
| bit 6-7 | Version    | 0-3   | Version number.                                  |

Encoding: `ProtocolVersion = (Version << 6) | ProtocolID`

Decoding: `ProtocolID = ProtocolVersion & 0x3F`, `Version = (ProtocolVersion >> 6) & 0x03`

Lighting EffectData uses `ProtocolVersion = 0x01` (version 0, protocol id `0x01`).

### Byte 1 — Flags

Flags select the optional header fields and the payload format.

```
  7   6   5   4   3   2   1   0
+-------+-------+---+---+---+---+
|Reserv |Format |Cmp|Enc|CRC|Len|
| 2 bit | 2 bit | 1 | 1 | 1 | 1 |
+-------+-------+---+---+---+---+
```

| Bits    | Name             | Description                                                    |
|---------|------------------|----------------------------------------------------------------|
| bit 0   | HasPayloadLength | 1 = PayloadLength is present (2 bytes).                        |
| bit 1   | HasCRC           | 1 = CRC16 is present (2 bytes). Requires HasPayloadLength = 1. |
| bit 2   | Encrypted        | Reserved. Shall be 0.                                          |
| bit 3   | Compressed       | Reserved. Shall be 0.                                          |
| bit 4-5 | PayloadFormat    | `0x00` = CBOR (default). Other values are reserved.            |
| bit 6-7 | Reserved         | Shall be 0.                                                    |

Common values:

| Flags | Header length | Fields present                          |
|-------|---------------|-----------------------------------------|
| 0x00  | 2 bytes       | ProtocolVersion + Flags only            |
| 0x01  | 4 bytes       | + PayloadLength                         |
| 0x03  | 6 bytes       | + PayloadLength + CRC16                 |

Flags `0x02` (HasCRC without HasPayloadLength) is invalid. The CRC needs the payload boundary.

### Optional fields

- **PayloadLength** (2 bytes, big-endian): present when Flags bit 0 is 1. Byte length of the payload.
- **CRC16** (2 bytes, big-endian): present when Flags bit 1 is 1. CRC-16/MODBUS over the payload only, not the header.

## Payload

Maps use unsigned integer keys. Keys 0-23 encode as one CBOR byte. Key 24 and above encode as two-byte keys.

A color slot written as `3: <ColorTemp> | 4: <ColorXY>` means key 3 (ColorTemp) and key 4 (ColorXY) are mutually exclusive. When the slot is required, exactly one of them is present. When the slot is optional, either one may be present, or the slot may be omitted. Each entry of a ColorList follows the same rule.

- **ColorXY** (key 4) merges CIE X and Y into one unsigned integer: `ColorXY = (X << 16) | Y`. Decoding: `X = ColorXY >> 16`, `Y = ColorXY & 0xFFFF`. X and Y are each 0-65535. A value above 65535 is CBOR major type 0 with a 4-byte argument (`0x1A`).

### One light or several

- A top-level **map** is one light. The Channel key is absent.
- A top-level **array** is several lights. Each element is a map and contains the Channel key.

A product that exposes EffectOwner (EO) or EffectCapability (EC) uses the array form. Channel is the endpoint tag of that light endpoint. Endpoint tags usually start at 1 and increase by one. A Fixed Label with `Label` `"Number"` and `Value` `"1"` / `"2"` / `"3"` / `"4"` maps to Channel 1 / 2 / 3 / 4.

A product that does not expose EO or EC, for example a single light that only supports DynamicLighting (DL), uses the map form.

For an array:

- Each element describes one configured channel and includes Channel.
- An element may include OnOff. When OnOff is `false`, that channel is selected and stays off. ActionType, Level, and color may be omitted for that element.
- When OnOff is `true` or omitted, the element includes the fields that ActionType requires for that channel.
- A channel that is not in the array keeps its previous state.

### Keys

| Key | Name             | CBOR type    | Range       | Description                                                                                          |
|-----|------------------|--------------|-------------|------------------------------------------------------------------------------------------------------|
| 0   | ActionType       | unsigned int | 0-5         | Action type. Selects the rest of the map.                                                           |
| 1   | SegmentPattern   | unsigned int | 0-4         | Segment pattern.                                                                                     |
| 2   | Level            | unsigned int | 1-100 (%)   | Brightness percentage.                                                                               |
| 3   | ColorTemp        | unsigned int | mired       | Color temperature in mireds.                                                                         |
| 4   | ColorXY          | unsigned int | 0 to 2^32-1 | CIE XY merged: `(X << 16) \| Y`. X and Y are each 0-65535.                                           |
| 5   | Reserved         |              |             | Reserved.                                                                                            |
| 6   | RelativeLevel    | signed int   | 1-100 (%)   | Relative brightness percentage.                                                                      |
| 7   | DynamicEffectId  | unsigned int | see below   | Dynamic effect id.                                                                                   |
| 8   | Speed            | unsigned int | 1-100 (%)   | Speed percentage.                                                                                    |
| 9   | LedGridCount     | unsigned int | 1-255       | Number of LED grid units.                                                                            |
| 10  | HoldTime         | unsigned int | 100 ms      | Hold time of one step.                                                                               |
| 11  | TransitTime      | unsigned int | 100 ms      | Transition time between steps.                                                                       |
| 12  | CompletionAction | unsigned int | 0 or 2      | What happens when a sequence finishes.                                                               |
| 13  | LoopCount        | unsigned int | 0-255       | Loop count. 0 means forever.                                                                         |
| 14  | GradientEnabled  | bool         |             | Gradient on or off.                                                                                  |
| 15  | SegmentCount     | unsigned int | 0-255       | Number of segments. Matches SegmentList.                                                             |
| 16  | SegmentList      | array of map |             | Segment definitions.                                                                                 |
| 17  | StepCount        | unsigned int | 0-255       | Number of steps. Matches StepList.                                                                   |
| 18  | StepList         | array of map |             | Step definitions.                                                                                    |
| 19  | ColorCount       | unsigned int | 0-255       | Number of colors. Matches ColorList.                                                                 |
| 20  | ColorList        | array of map |             | Colors.                                                                                              |
| 21  | Variant          | unsigned int | 0-2         | Effect size. 0 small, 1 medium, 2 large.                                                             |
| 22  | BlinkDensity     | unsigned int | 1-10        | Blink density. 1 is the lowest, 10 the highest.                                                      |
| 23  | Channel          | unsigned int | 1-255       | Endpoint tag of the light. Required on each element of a multi-channel array. Usually 1, 2, 3, …     |
| 24  | OnOff            | bool         |             | `false`: the channel is selected and stays off. `true` or omitted: apply the effect on that channel. |
| 25  | NaturalEffectId  | unsigned int | see below   | Natural effect id. Used when ActionType is NaturalEffect.                                           |
| 26  | DurationS        | unsigned int | 0-65535 s   | Duration in seconds. 0 means run continuously.                                                       |
| 27  | RandSeed         | unsigned int | 0-65535     | 0: the device may choose a seed. 1-65535: the device uses this seed.                                 |
| 28  | StartOrder       | unsigned int | 1-255       | Start order. Smaller values start earlier, usually 1, 2, 3, …                                       |

### ActionType

| Value | Name                 | Required keys                                                                                                                                                          |
|-------|----------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 0x00  | StaticEffect         | 2 (Level). 3 or 4 (ColorTemp or ColorXY) is optional.                                                                                                                  |
| 0x01  | DynamicEffect        | 7 (DynamicEffectId). 8, 19, 20 (Speed, ColorCount, ColorList) follow the structure below.                                                                              |
| 0x02  | SequenceEffect       | 12, 13, 17, 18 (CompletionAction, LoopCount, StepCount, StepList).                                                                                                     |
| 0x03  | SegmentStaticEffect  | 1 (SegmentPattern). Whole also uses 2 and 3 or 4. The other patterns use 15 and 16 (SegmentCount, SegmentList).                                                        |
| 0x04  | SegmentDynamicEffect | 15, 16 (SegmentCount, SegmentList).                                                                                                                                    |
| 0x05  | NaturalEffect        | 25 (NaturalEffectId) and 3 or 4 (ColorTemp or ColorXY, one of them). Optional: 26, 27, 28, 2, 8, 21 (DurationS, RandSeed, StartOrder, Level, Speed, Variant).         |

The detailed structures below mark each key required or optional. An omitted optional key uses the device default.

### DynamicEffectId

DynamicEffectId values are independent of NaturalEffectId.

| Value | Name                     | Description                |
|-------|--------------------------|----------------------------|
| 0     | Undefined                | Undefined                  |
| 1     | Breathe                  | Breathing                  |
| 2     | Candle                   | Candle light               |
| 3     | Colorful                 | Colorful                   |
| 4     | Blink                    | Blinking                   |
| 5     | Gradient                 | Gradient                   |
| 6     | AlternateBreath          | Alternating breath         |
| 7     | ForwardFlow              | Forward flow               |
| 8     | ReverseFlow              | Reverse flow               |
| 9     | Jump                     | Color jump                 |
| 10    | Celebration              | Celebration                |
| 11    | BidirectionalCelebration | Bidirectional celebration  |
| 12    | Chase                    | Chase                      |
| 13    | ReverseChase             | Reverse chase              |
| 14    | Firefly                  | Firefly                    |
| 15    | Starry                   | Starry sky                 |
| 16    | Bounce                   | Bounce                     |
| 17    | Meteor                   | Meteor                     |
| 18    | ReverseMeteor            | Reverse meteor             |
| 19    | Stack                    | Stack                      |
| 20    | Fireworks                | Fireworks                  |
| 21    | ColorBands               | Color bands                |
| 22    | Wave                     | Wave                       |
| 23    | Morph                    | Morph                      |
| 24    | CloudDrift               | Cloud drift                |
| 25    | Flame                    | Flame                      |
| 26    | Diffusion                | Diffusion                  |

### NaturalEffectId

Every NaturalEffectId uses the same optional keys. This revision does not define per-effect required keys or per-effect parameter meanings.

| Value | Name               |
|-------|--------------------|
| 0     | NearThunder        |
| 1     | DistantThunder     |
| 2     | Meteor             |
| 3     | Firefly            |
| 4     | BlueSkyWhiteClouds |
| 5     | Overcast           |

### CompletionAction

| Value | Name     | Description        |
|-------|----------|--------------------|
| 0     | TurnOff  | Turn the light off |
| 1     | Reserved | Reserved           |
| 2     | Hold     | Hold the last step |

### SegmentPattern

| Value | Name     | Description                              |
|-------|----------|------------------------------------------|
| 0     | Whole    | The whole light, no segments             |
| 1     | UnitLoop | Segments repeat                           |
| 2     | Even     | Segments of equal size                    |
| 3     | Custom   | Each segment has its own size and level   |
| 4     | DIY      | Each segment has its own size and color   |

## ActionType layouts

### StaticEffect (0x00)

```
{
  0: <ActionType>,             // required, 0x00
  2: <Level>,                  // required, brightness %
  3: <ColorTemp> | 4: <ColorXY> // optional color
}
```

### DynamicEffect (0x01)

```
{
  0:  <ActionType>,              // required, 0x01
  7:  <DynamicEffectId>,         // required
  8:  <Speed>,                   // optional, speed %
  21: <Variant>,                 // optional
  22: <BlinkDensity>,            // optional
  19: <ColorCount>,              // optional, number of colors N
  20: [                          // optional color list
    { 3: <ColorTemp> | 4: <ColorXY> }, // required color
    ...
  ]
}
```

### SequenceEffect (0x02)

```
{
  0:  <ActionType>,        // required, 0x02
  12: <CompletionAction>,  // required
  13: <LoopCount>,         // required, 0 means forever
  17: <StepCount>,         // required, number of steps N
  18: [                    // required step list
    {
      10: <HoldTime>,                  // required, 100 ms units
      11: <TransitTime>,               // required, 100 ms units
      2:  <Level>,                     // required, brightness %
      3: <ColorTemp> | 4: <ColorXY>    // optional color
    },
    ...
  ]
}
```

### SegmentStaticEffect (0x03)

The map depends on SegmentPattern (key 1).

Whole (SegmentPattern 0). One color for the whole light.

```
{
  0: <ActionType>,              // required, 0x03
  1: <SegmentPattern>,          // required, 0
  2: <Level>,                   // required, brightness %
  3: <ColorTemp> | 4: <ColorXY> // optional color
}
```

UnitLoop (SegmentPattern 1). Segments repeat.

```
{
  0:  <ActionType>,              // required, 0x03
  1:  <SegmentPattern>,          // required, 1
  15: <SegmentCount>,             // required, number of segments N
  16: [                            // required segment list
    {
      9: <LedGridCount>,              // required
      3: <ColorTemp> | 4: <ColorXY>   // required color
    },
    ...
  ]
}
```

Even (SegmentPattern 2). Equal segments, with a gradient switch.

```
{
  0:  <ActionType>,              // required, 0x03
  1:  <SegmentPattern>,          // required, 2
  14: <GradientEnabled>,          // required
  15: <SegmentCount>,             // required, number of segments N
  16: [                            // required segment list
    {
      3: <ColorTemp> | 4: <ColorXY>   // required color
    },
    ...
  ]
}
```

Custom (SegmentPattern 3). Each segment has its own length and relative brightness.

```
{
  0:  <ActionType>,              // required, 0x03
  1:  <SegmentPattern>,          // required, 3
  14: <GradientEnabled>,          // required
  15: <SegmentCount>,             // required, number of segments N
  16: [                            // required segment list
    {
      9: <LedGridCount>,              // required
      6: <RelativeLevel>,             // required, relative brightness %
      3: <ColorTemp> | 4: <ColorXY>   // optional color
    },
    ...
  ]
}
```

DIY (SegmentPattern 4).

```
{
  0:  <ActionType>,              // required, 0x03
  1:  <SegmentPattern>,          // required, 4
  15: <SegmentCount>,             // required, number of segments N
  16: [                            // required segment list
    {
      9: <LedGridCount>,              // required
      3: <ColorTemp> | 4: <ColorXY>   // optional color
    },
    ...
  ]
}
```

### SegmentDynamicEffect (0x04)

Each segment has its own dynamic effect, speed, and color list. DynamicEffectId, Speed, Variant, BlinkDensity, ColorCount, and ColorList may be omitted. An omitted key uses the device default.

```
{
  0:  <ActionType>,        // required, 0x04
  15: <SegmentCount>,       // required, number of segments N
  16: [                     // required segment list
    {
      9:  <LedGridCount>,     // required
      7:  <DynamicEffectId>,  // optional
      8:  <Speed>,            // optional
      21: <Variant>,          // optional
      22: <BlinkDensity>,     // optional
      19: <ColorCount>,       // optional
      20: [                   // optional color list
        { 3: <ColorTemp> | 4: <ColorXY> },
        ...
      ]
    },
    ...
  ]
}
```

### NaturalEffect (0x05)

Every NaturalEffectId uses this map. ColorTemp and ColorXY are mutually exclusive and one of them is required. The other keys are optional.

```
{
  0:  5,                         // required, NaturalEffect
  25: <NaturalEffectId>,         // required
  3: <ColorTemp> | 4: <ColorXY>, // required color
  26: <DurationS>,               // optional, 0-65535 s, 0 means continuous
  27: <RandSeed>,                // optional, 0 means the device chooses
  28: <StartOrder>,              // optional, 1-255
  2:  <Level>,                  // optional, brightness 1-100%
  8:  <Speed>,                  // optional, speed 1-100%
  21: <Variant>                  // optional, 0-2
}
```

## Examples

Headers below are `01 00`: version 0, protocol id `0x01`, no length and no CRC.

### StaticEffect, red at 80%

ActionType StaticEffect, Level 80, ColorXY `0x9E9A4246` (red).

CBOR diagnostic: `{0: 0, 2: 80, 4: 2660909638}`

```
Header:  01 00
Payload: A3 00 00 02 18 50 04 1A 9E 9A 42 46
Total:   14 bytes
```

### DynamicEffect, Colorful, three colors

ActionType DynamicEffect, DynamicEffectId 3 (Colorful), Speed 50%, colors red, green, and blue.

CBOR diagnostic: `{0: 1, 7: 3, 8: 50, 19: 3, 20: [{4: 2660909638}, {4: 1310044852}, {4: 616043336}]}`

```
Header:  01 00
Payload: A5 00 01 07 03 08 18 32 13 03 14 83
         A1 04 1A 9E 9A 42 46
         A1 04 1A 4E 15 B2 B4
         A1 04 1A 24 B8 13 48
Total:   35 bytes
```

### SequenceEffect, red to warm white, three loops

ActionType SequenceEffect, CompletionAction Hold, LoopCount 3, two steps.

CBOR diagnostic: `{0: 2, 12: 2, 13: 3, 17: 2, 18: [{10: 20, 11: 10, 2: 100, 4: 2660909638}, {10: 20, 11: 10, 2: 100, 3: 172}]}`

```
Header:  01 00
Payload: A5 00 02 0C 02 0D 03 11 02 12 82
         A4 0A 14 0B 0A 02 18 64 04 1A 9E 9A 42 46
         A4 0A 14 0B 0A 02 18 64 03 18 AC
Total:   38 bytes
```

### Several lights

A product with EffectOwner (EO) or EffectCapability (EC) reports endpoint tags 1, 2, 3, and 4. This EffectData sets three channels and leaves endpoint tag 4 unchanged.

- Channel 1: StaticEffect, Level 80%, ColorXY red (`0x9E9A4246`)
- Channel 2: DynamicEffect, DynamicEffectId Colorful (3), Speed 50%, colors red, green, and blue
- Channel 3: selected and off (`OnOff` false)
- Channel 4: absent, so it keeps its previous state

```
[
  {23: 1, 0: 0, 2: 80, 4: 2660909638},
  {23: 2, 0: 1, 7: 3, 8: 50, 19: 3, 20: [{4: 2660909638}, {4: 1310044852}, {4: 616043336}]},
  {23: 3, 24: false}
]
```

```
Header:  01 00
Payload: 83
         A4 17 01 00 00 02 18 50 04 1A 9E 9A 42 46
         A6 17 02 00 01 07 03 08 18 32 13 03 14 83
           A1 04 1A 9E 9A 42 46
           A1 04 1A 4E 15 B2 B4
           A1 04 1A 24 B8 13 48
         A2 17 03 18 18 F4
Total:   58 bytes
```

### NaturalEffect, NearThunder

ActionType NaturalEffect, NaturalEffectId NearThunder (0), ColorTemp 250, DurationS 30, RandSeed 0, StartOrder 1, Level 80%, Speed 50%, Variant 1.

CBOR diagnostic: `{0: 5, 25: 0, 3: 250, 26: 30, 27: 0, 28: 1, 2: 80, 8: 50, 21: 1}`

```
Header:  01 00
Payload: A9 00 05 18 19 00 03 18 FA 18 1A 18 1E 18 1B 00 18 1C 01 02 18 50 08 18 32 15 01
Total:   29 bytes
```
