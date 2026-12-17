"""AqaraLightingCluster cluster definition (auto-generated, DO NOT edit)."""

from __future__ import annotations

import typing
from dataclasses import dataclass, field
from enum import IntFlag

from ... import ChipUtility
from ...clusters.enum import MatterIntEnum
from ...tlv import float32, uint
from ..ClusterObjects import (Cluster, ClusterAttributeDescriptor, ClusterCommand, ClusterEvent, ClusterObject,
                              ClusterObjectDescriptor, ClusterObjectFieldDescriptor)
from ..Types import Nullable, NullValue


@dataclass
class AqaraLightingCluster(Cluster):
    id: typing.ClassVar[int] = 0x115FFC0F

    @ChipUtility.classproperty
    def descriptor(cls) -> ClusterObjectDescriptor:
        return ClusterObjectDescriptor(
            Fields=[
                ClusterObjectFieldDescriptor(Label="xCode", Tag=0x00000000, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="maxBrightness", Tag=0x00000001, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="minBrightness", Tag=0x00000002, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="initialBrightness", Tag=0x00000003, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="lightingCurvePower", Tag=0x00000004, Type=typing.Optional[float32]),
                ClusterObjectFieldDescriptor(Label="builtInEffects", Tag=0x00000005, Type=typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraBuiltInEffectStruct]]),
                ClusterObjectFieldDescriptor(Label="currentEffectID", Tag=0x00000006, Type=typing.Union[None, Nullable, uint]),
                ClusterObjectFieldDescriptor(Label="maxUserDefinedEffects", Tag=0x00000007, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="userDefinedEffects", Tag=0x00000008, Type=typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraUserDefinedEffectStruct]]),
                ClusterObjectFieldDescriptor(Label="maxEffectNameLength", Tag=0x00000009, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="effectOperationState", Tag=0x0000000A, Type=typing.Optional[AqaraLightingCluster.Enums.EffectOperationStateEnum]),
                ClusterObjectFieldDescriptor(Label="supportedActionTypes", Tag=0x0000000B, Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.ActionTypeEnum]]),
                ClusterObjectFieldDescriptor(Label="supportedDynamicEffectIDs", Tag=0x0000000C, Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.DynamicEffectIDEnum]]),
                ClusterObjectFieldDescriptor(Label="supportedSegmentPatterns", Tag=0x0000000D, Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.SegmentPatternEnum]]),
                ClusterObjectFieldDescriptor(Label="lightStripModel", Tag=0x0000000E, Type=typing.Union[None, Nullable, AqaraLightingCluster.Enums.LightStripModelEnum]),
                ClusterObjectFieldDescriptor(Label="supportedLightStripModels", Tag=0x0000000F, Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.LightStripModelEnum]]),
                ClusterObjectFieldDescriptor(Label="lightType", Tag=0x00000010, Type=typing.Optional[AqaraLightingCluster.Enums.LightTypeEnum]),
                ClusterObjectFieldDescriptor(Label="ledGridEnableMask", Tag=0x00000011, Type=typing.Optional[bytes]),
                ClusterObjectFieldDescriptor(Label="supportedLEDGridMask", Tag=0x00000012, Type=typing.Optional[bytes]),
                ClusterObjectFieldDescriptor(Label="enableMusicSync", Tag=0x00000013, Type=typing.Optional[bool]),
                ClusterObjectFieldDescriptor(Label="supportedMusicSyncEffects", Tag=0x00000014, Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum]]),
                ClusterObjectFieldDescriptor(Label="musicSyncEffect", Tag=0x00000015, Type=typing.Optional[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum]),
                ClusterObjectFieldDescriptor(Label="musicSyncSensitivity", Tag=0x00000016, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="musicSyncColorList", Tag=0x00000017, Type=typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraCieXyStruct]]),
                ClusterObjectFieldDescriptor(Label="maxMusicSyncColors", Tag=0x00000018, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="installationConfiguration", Tag=0x00000019, Type=typing.Optional[AqaraLightingCluster.Structs.AqaraInstallationConfigurationStruct]),
                ClusterObjectFieldDescriptor(Label="shortcutEffects", Tag=0x0000001A, Type=typing.Optional[typing.List[uint]]),
                ClusterObjectFieldDescriptor(Label="maxShortcutEffects", Tag=0x0000001B, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="maxOnTransitionTime", Tag=0x0000001C, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="maxOffTransitionTime", Tag=0x0000001D, Type=typing.Optional[uint]),
                ClusterObjectFieldDescriptor(Label="wireReversed", Tag=0x0000001E, Type=typing.Optional[bool]),
                ClusterObjectFieldDescriptor(Label="endpointList", Tag=0x0000001F, Type=typing.Optional[typing.List[uint]]),
                ClusterObjectFieldDescriptor(Label="supportedNaturalEffectIDs", Tag=0x00000020, Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.NaturalEffectIDEnum]]),
                ClusterObjectFieldDescriptor(Label="ledLayoutPositions", Tag=0x00000021, Type=typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraLEDLayoutPointStruct]]),
                ClusterObjectFieldDescriptor(Label="colorTemperatureMode", Tag=0x00000022, Type=typing.Optional[AqaraLightingCluster.Enums.ColorTemperatureModeEnum]),
                ClusterObjectFieldDescriptor(Label="generatedCommandList", Tag=0x0000FFF8, Type=typing.List[uint]),
                ClusterObjectFieldDescriptor(Label="acceptedCommandList", Tag=0x0000FFF9, Type=typing.List[uint]),
                ClusterObjectFieldDescriptor(Label="attributeList", Tag=0x0000FFFB, Type=typing.List[uint]),
                ClusterObjectFieldDescriptor(Label="featureMap", Tag=0x0000FFFC, Type=uint),
                ClusterObjectFieldDescriptor(Label="clusterRevision", Tag=0x0000FFFD, Type=uint),
            ])

    xCode: typing.Optional[uint] = None
    maxBrightness: typing.Optional[uint] = None
    minBrightness: typing.Optional[uint] = None
    initialBrightness: typing.Optional[uint] = None
    lightingCurvePower: typing.Optional[float32] = None
    builtInEffects: typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraBuiltInEffectStruct]] = None
    currentEffectID: typing.Union[None, Nullable, uint] = None
    maxUserDefinedEffects: typing.Optional[uint] = None
    userDefinedEffects: typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraUserDefinedEffectStruct]] = None
    maxEffectNameLength: typing.Optional[uint] = None
    effectOperationState: typing.Optional[AqaraLightingCluster.Enums.EffectOperationStateEnum] = None
    supportedActionTypes: typing.Optional[typing.List[AqaraLightingCluster.Enums.ActionTypeEnum]] = None
    supportedDynamicEffectIDs: typing.Optional[typing.List[AqaraLightingCluster.Enums.DynamicEffectIDEnum]] = None
    supportedSegmentPatterns: typing.Optional[typing.List[AqaraLightingCluster.Enums.SegmentPatternEnum]] = None
    lightStripModel: typing.Union[None, Nullable, AqaraLightingCluster.Enums.LightStripModelEnum] = None
    supportedLightStripModels: typing.Optional[typing.List[AqaraLightingCluster.Enums.LightStripModelEnum]] = None
    lightType: typing.Optional[AqaraLightingCluster.Enums.LightTypeEnum] = None
    ledGridEnableMask: typing.Optional[bytes] = None
    supportedLEDGridMask: typing.Optional[bytes] = None
    enableMusicSync: typing.Optional[bool] = None
    supportedMusicSyncEffects: typing.Optional[typing.List[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum]] = None
    musicSyncEffect: typing.Optional[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum] = None
    musicSyncSensitivity: typing.Optional[uint] = None
    musicSyncColorList: typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraCieXyStruct]] = None
    maxMusicSyncColors: typing.Optional[uint] = None
    installationConfiguration: typing.Optional[AqaraLightingCluster.Structs.AqaraInstallationConfigurationStruct] = None
    shortcutEffects: typing.Optional[typing.List[uint]] = None
    maxShortcutEffects: typing.Optional[uint] = None
    maxOnTransitionTime: typing.Optional[uint] = None
    maxOffTransitionTime: typing.Optional[uint] = None
    wireReversed: typing.Optional[bool] = None
    endpointList: typing.Optional[typing.List[uint]] = None
    supportedNaturalEffectIDs: typing.Optional[typing.List[AqaraLightingCluster.Enums.NaturalEffectIDEnum]] = None
    ledLayoutPositions: typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraLEDLayoutPointStruct]] = None
    colorTemperatureMode: typing.Optional[AqaraLightingCluster.Enums.ColorTemperatureModeEnum] = None
    generatedCommandList: typing.List[uint] = field(default_factory=lambda: [])
    acceptedCommandList: typing.List[uint] = field(default_factory=lambda: [])
    attributeList: typing.List[uint] = field(default_factory=lambda: [])
    featureMap: uint = 0
    clusterRevision: uint = 0

    class Enums:
        class BuiltInEffectLabelIDEnum(MatterIntEnum):
            kMindfulnessBreath = 0x09
            kWakeUp = 0x0A
            kSleepCompanion = 0x0B
            kSecurity = 0x0C
            kColorful = 0x0D
            kCandle = 0x0E
            kWork = 0x0F
            kGoodNight = 0x10
            kLeisure = 0x11
            kReading = 0x12
            kBreathe = 0x13
            kSunrise = 0x14
            kClearSky = 0x15
            kSunset = 0x16
            kFlowerSea = 0x18
            kForest = 0x19
            kAurora = 0x1A
            kChristmas = 0x1B
            kHalloween = 0x1C
            kCandyCane = 0x1D
            kIndependenceDay = 0x1E
            kThanksgiving = 0x1F
            kNewYearsEve = 0x20
            kCheer = 0x21
            kTipsy = 0x22
            kDopamine = 0x23
            kNeon = 0x24
            kSettingSun = 0x25
            kBlues = 0x26
            kStream = 0x27
            kRipple = 0x28
            kFirefly = 0x29
            kSecretRealm = 0x2A
            kBlueSkyWhiteClouds = 0x2B
            kGoldenBeach = 0x2C
            kSunriseGlow = 0x2D
            kSunsetGlow = 0x2E
            kBeach = 0x2F
            kClouds = 0x30
            kAutumn = 0x31
            kDawn = 0x32
            kEveningGlow = 0x33
            kManor = 0x34
            kWelcome = 0x35
            kCompanion = 0x36
            kNight = 0x37
            kNewYear = 0x38
            kEaster = 0x39
            kValentinesDay = 0x3A
            kFathersDay = 0x3B
            kMothersDay = 0x3C
            kHoliday = 0x3D
            kFourLeafClover = 0x3E
            kHighlight = 0x3F
            kZen = 0x40
            kHealing = 0x41
            kSweet = 0x42
            kJoy = 0x43
            kDream = 0x44
            kDynamic = 0x45
            kEarlySpring = 0x46
            kMidsummer = 0x47
            kWinterSnow = 0x48
            kTwilight = 0x4A
            kOcean = 0x4C
            kMorningMist = 0x4F
            kNebula = 0x51
            kDeepSpace = 0x53
            kGlacier = 0x54
            kSandDune = 0x55
            kLava = 0x56
            kWarmth = 0x57
            kFocus = 0x58
            kWindowCoveringWakeUp = 0x59
            kSunsetSleep = 0x5A
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 91

        class EffectOperationStateEnum(MatterIntEnum):
            kIdle = 0x00
            kExecuting = 0x01
            kPreviewing = 0x02
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 3

        class ActionTypeEnum(MatterIntEnum):
            kStaticEffect = 0x00
            kDynamicEffect = 0x01
            kSequenceEffect = 0x02
            kSegmentStaticEffect = 0x03
            kSegmentDynamicEffect = 0x04
            kNaturalEffect = 0x05
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 6

        class DynamicEffectIDEnum(MatterIntEnum):
            kUndefined = 0x00
            kBreathe = 0x01
            kCandle = 0x02
            kColorful = 0x03
            kBlink = 0x04
            kGradient = 0x05
            kAlternateBreath = 0x06
            kForwardFlow = 0x07
            kReverseFlow = 0x08
            kJump = 0x09
            kCelebration = 0x0A
            kBidirectionalCelebration = 0x0B
            kChase = 0x0C
            kReverseChase = 0x0D
            kFirefly = 0x0E
            kStarry = 0x0F
            kBounce = 0x10
            kMeteor = 0x11
            kReverseMeteor = 0x12
            kStack = 0x13
            kFireworks = 0x14
            kColorBands = 0x15
            kWave = 0x16
            kMorph = 0x17
            kCloudDrift = 0x18
            kFlame = 0x19
            kDiffusion = 0x1A
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 27

        class SegmentPatternEnum(MatterIntEnum):
            kWhole = 0x00
            kUnitLoop = 0x01
            kEven = 0x02
            kCustom = 0x03
            kDIY = 0x04
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 5

        class LightStripModelEnum(MatterIntEnum):
            kUndefined = 0x00
            kDCLBDD01LM = 0x01
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 2

        class LightTypeEnum(MatterIntEnum):
            kGenericLight = 0x00
            kCeilingLight = 0x01
            kBulb = 0x02
            kEavesLight = 0x03
            kFloorLamp = 0x04
            kStringLight = 0x05
            kDimmingDriver = 0x06
            kLightStrip = 0x07
            kTrackLight = 0x08
            kPendantLight = 0x09
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 10

        class MusicSyncEffectIDEnum(MatterIntEnum):
            kUndefined = 0x00
            kStretch = 0x01
            kPulse = 0x02
            kRunning = 0x03
            kBlink = 0x04
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 5

        class NaturalEffectIDEnum(MatterIntEnum):
            kNearThunder = 0x00
            kDistantThunder = 0x01
            kMeteor = 0x02
            kFirefly = 0x03
            kBlueSkyWhiteClouds = 0x04
            kOvercast = 0x05
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 6

        class ColorTemperatureModeEnum(MatterIntEnum):
            kNaturalColorTemperature = 0x00
            kTraditionalColorTemperature = 0x01
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 2

        class StatusCodeEnum(MatterIntEnum):
            kSuccess = 0x00
            kFailure = 0x01
            kInvalidEffect = 0x02
            kEffectNotActive = 0x03
            kEffectNotFound = 0x04
            kNotUserDefined = 0x05
            kMaxEffectsReached = 0x06
            kInvalidConfiguration = 0x07
            # All received enum values that are not listed above will be mapped
            # to kUnknownEnumValue. This is a helper enum value that should only
            # be used by code to process how it handles receiving an unknown
            # enum value. This specific value should never be transmitted.
            kUnknownEnumValue = 8

    class Bitmaps:
        class Feature(IntFlag):
            kDynamicLighting = 0x1
            kNaturalLight = 0x2
            kLightStripModel = 0x4
            kLEDGridConfiguration = 0x8
            kMusicSync = 0x10
            kInstallationConfiguration = 0x20
            kShortcutEffects = 0x40
            kDimming = 0x80
            kEffectOwner = 0x100
            kEffectCapability = 0x200
            kLEDLayout = 0x400

    class Structs:
        @dataclass
        class AqaraBuiltInEffectStruct(ClusterObject):
            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=0, Type=uint),
                        ClusterObjectFieldDescriptor(Label="builtInEffectLabelID", Tag=1, Type=AqaraLightingCluster.Enums.BuiltInEffectLabelIDEnum),
                    ])

            effectID: uint = 0
            builtInEffectLabelID: AqaraLightingCluster.Enums.BuiltInEffectLabelIDEnum = 0

        @dataclass
        class AqaraUserDefinedEffectStruct(ClusterObject):
            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=0, Type=uint),
                        ClusterObjectFieldDescriptor(Label="effectName", Tag=1, Type=str),
                    ])

            effectID: uint = 0
            effectName: str = ""

        @dataclass
        class AqaraCieXyStruct(ClusterObject):
            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="x", Tag=0, Type=uint),
                        ClusterObjectFieldDescriptor(Label="y", Tag=1, Type=uint),
                    ])

            x: uint = 0
            y: uint = 0

        @dataclass
        class AqaraInstallationConfigurationStruct(ClusterObject):
            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="eavesWhiteLightCount", Tag=0, Type=typing.Union[None, Nullable, uint]),
                        ClusterObjectFieldDescriptor(Label="eavesBlueLightCount", Tag=1, Type=typing.Union[None, Nullable, uint]),
                        ClusterObjectFieldDescriptor(Label="stringLightLengthSelection", Tag=2, Type=typing.Union[None, Nullable, uint]),
                        ClusterObjectFieldDescriptor(Label="lightStripTrimSegmentCount", Tag=3, Type=typing.Union[None, Nullable, uint]),
                    ])

            eavesWhiteLightCount: typing.Union[None, Nullable, uint] = None
            eavesBlueLightCount: typing.Union[None, Nullable, uint] = None
            stringLightLengthSelection: typing.Union[None, Nullable, uint] = None
            lightStripTrimSegmentCount: typing.Union[None, Nullable, uint] = None

        @dataclass
        class AqaraLEDLayoutPointStruct(ClusterObject):
            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="x", Tag=0, Type=uint),
                        ClusterObjectFieldDescriptor(Label="y", Tag=1, Type=uint),
                    ])

            x: uint = 0
            y: uint = 0

        @dataclass
        class AqaraEffectStatusStruct(ClusterObject):
            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=1, Type=uint),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0
            effectID: uint = 0

    class Commands:
        @dataclass
        class StartEffect(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000000
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'StartEffectResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=0, Type=uint),
                    ])

            effectID: uint = 0

        @dataclass
        class GetEffectData(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000002
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'GetEffectDataResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=0, Type=uint),
                    ])

            effectID: uint = 0

        @dataclass
        class AddUserDefinedEffect(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000004
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'AddUserDefinedEffectResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectName", Tag=0, Type=str),
                        ClusterObjectFieldDescriptor(Label="effectData", Tag=1, Type=bytes),
                    ])

            effectName: str = ""
            effectData: bytes = b""

        @dataclass
        class UpdateUserDefinedEffect(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000006
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'UpdateUserDefinedEffectResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=0, Type=uint),
                        ClusterObjectFieldDescriptor(Label="effectName", Tag=1, Type=typing.Optional[str]),
                        ClusterObjectFieldDescriptor(Label="effectData", Tag=2, Type=typing.Optional[bytes]),
                    ])

            effectID: uint = 0
            effectName: typing.Optional[str] = None
            effectData: typing.Optional[bytes] = None

        @dataclass
        class RemoveUserDefinedEffect(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000008
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'RemoveUserDefinedEffectResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=0, Type=uint),
                    ])

            effectID: uint = 0

        @dataclass
        class PreviewEffect(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x0000000A
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'PreviewEffectResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectData", Tag=0, Type=bytes),
                    ])

            effectData: bytes = b""

        @dataclass
        class StopPreview(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x0000000C
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'StopPreviewResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                    ])


        @dataclass
        class PreviewTransition(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x0000000E
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'PreviewTransitionResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="onTransitionTime", Tag=0, Type=uint),
                        ClusterObjectFieldDescriptor(Label="offTransitionTime", Tag=1, Type=uint),
                        ClusterObjectFieldDescriptor(Label="lightingCurvePower", Tag=2, Type=float32),
                        ClusterObjectFieldDescriptor(Label="initialBrightness", Tag=3, Type=uint),
                    ])

            onTransitionTime: uint = 0
            offTransitionTime: uint = 0
            lightingCurvePower: float32 = 0.0
            initialBrightness: uint = 0

        @dataclass
        class EnterConfigurationMode(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000010
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'EnterConfigurationModeResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="stage", Tag=0, Type=uint),
                    ])

            stage: uint = 0

        @dataclass
        class RemoveUserDefinedEffects(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000012
            is_client: typing.ClassVar[bool] = True
            response_type: typing.ClassVar[typing.Optional[str]] = 'RemoveUserDefinedEffectsResponse'

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="effectIDs", Tag=0, Type=typing.List[uint]),
                    ])

            effectIDs: typing.List[uint] = field(default_factory=lambda: [])

        @dataclass
        class StartEffectResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000001
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=1, Type=uint),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0
            effectID: uint = 0

        @dataclass
        class GetEffectDataResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000003
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=1, Type=uint),
                        ClusterObjectFieldDescriptor(Label="effectData", Tag=2, Type=typing.Optional[bytes]),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0
            effectID: uint = 0
            effectData: typing.Optional[bytes] = None

        @dataclass
        class AddUserDefinedEffectResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000005
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=1, Type=typing.Optional[uint]),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0
            effectID: typing.Optional[uint] = None

        @dataclass
        class UpdateUserDefinedEffectResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000007
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=1, Type=uint),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0
            effectID: uint = 0

        @dataclass
        class RemoveUserDefinedEffectResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000009
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                        ClusterObjectFieldDescriptor(Label="effectID", Tag=1, Type=uint),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0
            effectID: uint = 0

        @dataclass
        class PreviewEffectResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x0000000B
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0

        @dataclass
        class StopPreviewResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x0000000D
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0

        @dataclass
        class PreviewTransitionResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x0000000F
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0

        @dataclass
        class EnterConfigurationModeResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000011
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="status", Tag=0, Type=AqaraLightingCluster.Enums.StatusCodeEnum),
                    ])

            status: AqaraLightingCluster.Enums.StatusCodeEnum = 0

        @dataclass
        class RemoveUserDefinedEffectsResponse(ClusterCommand):
            cluster_id: typing.ClassVar[int] = 0x115FFC0F
            command_id: typing.ClassVar[int] = 0x00000013
            is_client: typing.ClassVar[bool] = False
            response_type: typing.ClassVar[typing.Optional[str]] = None

            @ChipUtility.classproperty
            def descriptor(cls) -> ClusterObjectDescriptor:
                return ClusterObjectDescriptor(
                    Fields=[
                        ClusterObjectFieldDescriptor(Label="results", Tag=0, Type=typing.List[AqaraLightingCluster.Structs.AqaraEffectStatusStruct]),
                    ])

            results: typing.List[AqaraLightingCluster.Structs.AqaraEffectStatusStruct] = field(default_factory=lambda: [])

    class Attributes:
        @dataclass
        class XCode(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000000

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class MaxBrightness(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000001

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class MinBrightness(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000002

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class InitialBrightness(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000003

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class LightingCurvePower(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000004

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[float32])

            value: typing.Optional[float32] = None

        @dataclass
        class BuiltInEffects(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000005

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraBuiltInEffectStruct]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraBuiltInEffectStruct]] = None

        @dataclass
        class CurrentEffectID(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000006

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Union[None, Nullable, uint])

            value: typing.Union[None, Nullable, uint] = None

        @dataclass
        class MaxUserDefinedEffects(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000007

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class UserDefinedEffects(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000008

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraUserDefinedEffectStruct]])

            value: typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraUserDefinedEffectStruct]] = None

        @dataclass
        class MaxEffectNameLength(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000009

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class EffectOperationState(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000000A

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[AqaraLightingCluster.Enums.EffectOperationStateEnum])

            value: typing.Optional[AqaraLightingCluster.Enums.EffectOperationStateEnum] = None

        @dataclass
        class SupportedActionTypes(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000000B

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.ActionTypeEnum]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Enums.ActionTypeEnum]] = None

        @dataclass
        class SupportedDynamicEffectIDs(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000000C

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.DynamicEffectIDEnum]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Enums.DynamicEffectIDEnum]] = None

        @dataclass
        class SupportedSegmentPatterns(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000000D

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.SegmentPatternEnum]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Enums.SegmentPatternEnum]] = None

        @dataclass
        class LightStripModel(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000000E

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Union[None, Nullable, AqaraLightingCluster.Enums.LightStripModelEnum])

            value: typing.Union[None, Nullable, AqaraLightingCluster.Enums.LightStripModelEnum] = None

        @dataclass
        class SupportedLightStripModels(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000000F

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.LightStripModelEnum]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Enums.LightStripModelEnum]] = None

        @dataclass
        class LightType(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000010

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[AqaraLightingCluster.Enums.LightTypeEnum])

            value: typing.Optional[AqaraLightingCluster.Enums.LightTypeEnum] = None

        @dataclass
        class LEDGridEnableMask(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000011

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[bytes])

            value: typing.Optional[bytes] = None

        @dataclass
        class SupportedLEDGridMask(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000012

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[bytes])

            value: typing.Optional[bytes] = None

        @dataclass
        class EnableMusicSync(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000013

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[bool])

            value: typing.Optional[bool] = None

        @dataclass
        class SupportedMusicSyncEffects(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000014

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum]] = None

        @dataclass
        class MusicSyncEffect(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000015

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum])

            value: typing.Optional[AqaraLightingCluster.Enums.MusicSyncEffectIDEnum] = None

        @dataclass
        class MusicSyncSensitivity(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000016

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class MusicSyncColorList(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000017

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraCieXyStruct]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Structs.AqaraCieXyStruct]] = None

        @dataclass
        class MaxMusicSyncColors(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000018

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class InstallationConfiguration(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000019

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[AqaraLightingCluster.Structs.AqaraInstallationConfigurationStruct])

            value: typing.Optional[AqaraLightingCluster.Structs.AqaraInstallationConfigurationStruct] = None

        @dataclass
        class ShortcutEffects(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000001A

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[uint]])

            value: typing.Optional[typing.List[uint]] = None

        @dataclass
        class MaxShortcutEffects(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000001B

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class MaxOnTransitionTime(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000001C

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class MaxOffTransitionTime(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000001D

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[uint])

            value: typing.Optional[uint] = None

        @dataclass
        class WireReversed(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000001E

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[bool])

            value: typing.Optional[bool] = None

        @dataclass
        class EndpointList(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000001F

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[uint]])

            value: typing.Optional[typing.List[uint]] = None

        @dataclass
        class SupportedNaturalEffectIDs(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000020

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[typing.List[AqaraLightingCluster.Enums.NaturalEffectIDEnum]])

            value: typing.Optional[typing.List[AqaraLightingCluster.Enums.NaturalEffectIDEnum]] = None

        @dataclass
        class LEDLayoutPositions(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000021

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraLEDLayoutPointStruct]])

            value: typing.Union[None, Nullable, typing.List[AqaraLightingCluster.Structs.AqaraLEDLayoutPointStruct]] = None

        @dataclass
        class ColorTemperatureMode(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x00000022

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.Optional[AqaraLightingCluster.Enums.ColorTemperatureModeEnum])

            value: typing.Optional[AqaraLightingCluster.Enums.ColorTemperatureModeEnum] = None

        @dataclass
        class GeneratedCommandList(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000FFF8

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.List[uint])

            value: typing.List[uint] = field(default_factory=lambda: [])

        @dataclass
        class AcceptedCommandList(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000FFF9

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.List[uint])

            value: typing.List[uint] = field(default_factory=lambda: [])

        @dataclass
        class AttributeList(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000FFFB

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=typing.List[uint])

            value: typing.List[uint] = field(default_factory=lambda: [])

        @dataclass
        class FeatureMap(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000FFFC

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=uint)

            value: uint = 0

        @dataclass
        class ClusterRevision(ClusterAttributeDescriptor):
            @ChipUtility.classproperty
            def cluster_id(cls) -> int:
                return 0x115FFC0F

            @ChipUtility.classproperty
            def attribute_id(cls) -> int:
                return 0x0000FFFD

            @ChipUtility.classproperty
            def attribute_type(cls) -> ClusterObjectFieldDescriptor:
                return ClusterObjectFieldDescriptor(Type=uint)

            value: uint = 0
