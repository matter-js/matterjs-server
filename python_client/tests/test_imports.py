"""Smoke tests verifying all HA integration imports resolve."""

from typing import Any


def test_client_imports():
    """All client module imports used by HA integration must resolve."""
    from matter_server.client import MatterClient
    from matter_server.client.exceptions import CannotConnect, InvalidServerVersion

    assert MatterClient is not None
    assert CannotConnect is not None
    assert InvalidServerVersion is not None


def test_client_model_imports():
    """All client model imports used by HA integration must resolve."""
    from matter_server.client.models import device_types
    from matter_server.client.models.device_types import BridgedNode, DeviceType
    from matter_server.client.models.node import MatterEndpoint, MatterNode

    assert device_types is not None
    assert BridgedNode is not None
    assert DeviceType is not None
    assert MatterEndpoint is not None
    assert MatterNode is not None


def test_common_model_imports():
    """All common model imports used by HA integration must resolve."""
    from matter_server.common.errors import (
        MatterError,
        NodeNotExists,
        UpdateCheckError,
        UpdateError,
    )
    from matter_server.common.models import (
        EventType,
        MatterSoftwareVersion,
        ServerInfoMessage,
        UpdateSource,
    )

    assert EventType is not None
    assert ServerInfoMessage is not None
    assert MatterSoftwareVersion is not None
    assert UpdateSource is not None
    assert MatterError is not None
    assert NodeNotExists is not None
    assert UpdateCheckError is not None
    assert UpdateError is not None


def test_helper_imports():
    """All helper imports used by HA integration must resolve."""
    from matter_server.common.helpers.util import (
        create_attribute_path,
        create_attribute_path_from_attribute,
        dataclass_to_dict,
        parse_attribute_path,
    )

    assert create_attribute_path is not None
    assert create_attribute_path_from_attribute is not None
    assert dataclass_to_dict is not None
    assert parse_attribute_path is not None


def test_custom_cluster_imports():
    """All custom cluster imports used by HA integration must resolve."""
    from matter_server.common.custom_clusters import (
        DraftElectricalMeasurementCluster,
        EveCluster,
        HeimanCluster,
        IkeaValveCalibrationCluster,
        InovelliCluster,
        NeoCluster,
        ThirdRealityMeteringCluster,
        WagoCluster,
        ZimiSenoaCluster,
        ZimiSwitchCluster,
    )

    assert EveCluster is not None
    assert HeimanCluster is not None
    assert InovelliCluster is not None
    assert NeoCluster is not None
    assert ThirdRealityMeteringCluster is not None
    assert DraftElectricalMeasurementCluster is not None
    assert WagoCluster is not None
    assert hasattr(WagoCluster.Attributes, "DirectlyConnected")
    assert hasattr(WagoCluster.Attributes, "SwitchType")
    assert hasattr(IkeaValveCalibrationCluster.Attributes, "CalibrationStatus")
    assert hasattr(IkeaValveCalibrationCluster.Attributes, "LastCalibrationError")
    assert hasattr(IkeaValveCalibrationCluster.Commands, "TriggerCalibration")
    assert hasattr(ZimiSenoaCluster.Attributes, "LEDMode")
    assert ZimiSenoaCluster.Enums.LEDModeEnum.kFixed == 1
    assert hasattr(ZimiSenoaCluster.Attributes, "OnColor")
    assert hasattr(ZimiSwitchCluster.Attributes, "PowerLockEnable")
    assert hasattr(ZimiSwitchCluster.Attributes, "AutoOffTimeSecond")


def test_eve_new_attributes_exist():
    """New Eve attributes added for JS server must be accessible."""
    from matter_server.common.custom_clusters import EveCluster

    attrs = EveCluster.Attributes
    # New attributes
    assert hasattr(attrs, "GetConfig")
    assert hasattr(attrs, "SetConfig")
    assert hasattr(attrs, "LoggingMetadata")
    assert hasattr(attrs, "LoggingData")
    assert hasattr(attrs, "LastEventTime")
    assert hasattr(attrs, "StatusFault")
    assert hasattr(attrs, "ChildLock")
    assert hasattr(attrs, "Rloc16")
    # Existing attributes still present
    assert hasattr(attrs, "Watt")
    assert hasattr(attrs, "Voltage")
    assert hasattr(attrs, "Current")


def test_heiman_short_attribute_ids():
    """Heiman cluster must use short attribute IDs matching JS server."""
    from matter_server.common.custom_clusters import HeimanCluster

    assert HeimanCluster.Attributes.TamperAlarm.attribute_id == 0x0010
    assert HeimanCluster.Attributes.PreheatingState.attribute_id == 0x0011
    assert HeimanCluster.Attributes.NoDisturbingState.attribute_id == 0x0012
    assert HeimanCluster.Attributes.SensorType.attribute_id == 0x0013
    assert HeimanCluster.Attributes.SirenActive.attribute_id == 0x0014
    assert HeimanCluster.Attributes.AlarmMute.attribute_id == 0x0015
    assert HeimanCluster.Attributes.LowPowerMode.attribute_id == 0x0016
    assert HeimanCluster.Attributes.IndicatorEnable.attribute_id == 0x1004


def test_heiman_function_specific_clusters():
    """Heiman's published clusters expose their attributes, struct, enums and command fields."""
    from chip.clusters.Types import NullValue
    from chip.tlv import uint
    from matter_server.common.custom_clusters import (
        HeimanSmokeCoCluster,
        HeimanSoundCluster,
        HeimanSystemSettingsCluster,
        HeimanTemperatureHumidityCluster,
        HeimanVisualIndicatorCluster,
    )

    climate = HeimanTemperatureHumidityCluster
    assert climate.id == 0x120BFE90
    assert climate.Attributes.TemperatureOffset.attribute_type.Type == (int | None)
    assert climate.Attributes.VpdLowThreshold.attribute_id == 0x0011

    assert HeimanSmokeCoCluster.id == 0x120BFE91
    assert HeimanSmokeCoCluster.Attributes.SmokeRawValue.FromTagDictOrRawValue(None) == NullValue
    assert HeimanSmokeCoCluster.Attributes.SmokeRawValue.FromTagDictOrRawValue(b"\x01\xff") == b"\x01\xff"
    assert HeimanSmokeCoCluster.Enums.SmokeParticleTypeEnum.kFoam == 4

    assert HeimanVisualIndicatorCluster.id == 0x120BFE92
    assert HeimanVisualIndicatorCluster.Attributes.IndicatorLightLevelControl.attribute_id == 0x0001

    sound = HeimanSoundCluster
    assert sound.id == 0x120BFE93
    assert int(sound.Bitmaps.SoundBitmap.kTone911) == 0x40
    start = sound.Commands.StartSiren(sound=sound.Bitmaps.SoundBitmap.kDoorbell, duration=uint(60))
    assert start.ToTLV() == bytes.fromhex("1524000424013c18")

    settings = HeimanSystemSettingsCluster
    assert settings.id == 0x120BFEFF
    schedule = settings.Structs.HeimanDoNotDisturbScheduleStruct(startMinute=uint(1200), endMinute=uint(480))
    assert settings.Attributes.DoNotDisturbSchedule.FromTagDictOrRawValue({0: uint(1200), 1: uint(480)}) == schedule
    assert settings.Commands.PermitChildDeviceJoin.command_id == 0x00


def test_yeelight_vendor_ids():
    """Yeelight clusters use vendor-prefixed attribute and command ids, as the device reports them."""
    from matter_server.common.custom_clusters import (
        YeelightBasicConfigCluster,
        YeelightCubeControlCluster,
        YeelightEnhancedColorEffectConfigV2Cluster,
    )

    assert YeelightBasicConfigCluster.id == 0x1312FC01
    assert YeelightBasicConfigCluster.Attributes.LanControl.attribute_id == 0x13120001
    assert YeelightCubeControlCluster.Attributes.RotationAngle.attribute_id == 0x13120001
    effects = YeelightEnhancedColorEffectConfigV2Cluster
    assert effects.Commands.SetPresetsEffect.command_id == 0x1312000E
    assert effects.Commands.GetPersistEffectList.response_type == "GetPersistEffectListResponse"
    assert effects.Commands.SendGifDataFragmentResponse.command_id == 0x13120004


def test_polling_removed():
    """Polling infrastructure must not exist."""
    import matter_server.common.custom_clusters as cc

    assert not hasattr(cc, "should_poll_eve_energy")
    assert not hasattr(cc, "check_polled_attributes")
    assert not hasattr(cc, "VENDOR_ID_EVE")


def test_chip_objects_type_exports() -> None:
    """chip.clusters.Objects must export primitive types used by the HA integration."""
    from chip.clusters.Objects import Nullable, NullValue, float32, uint

    assert issubclass(uint, int), "uint must be a subclass of int"
    assert issubclass(float32, float), "float32 must be a subclass of float"
    assert issubclass(Nullable, object), "Nullable must be a class"
    assert isinstance(NullValue, Nullable), "NullValue must be an instance of Nullable"
    assert uint(42) == 42, "uint must be constructable from a positive int"


def test_administrator_commissioning_timed_invoke() -> None:
    """OpenCommissioningWindow must require timed invoke (security requirement)."""
    from chip.clusters.cluster_defs.AdministratorCommissioning import AdministratorCommissioning

    cls = AdministratorCommissioning.Commands.OpenCommissioningWindow
    assert hasattr(cls, "must_use_timed_invoke"), "OpenCommissioningWindow must have must_use_timed_invoke"
    assert cls.must_use_timed_invoke is True, "OpenCommissioningWindow.must_use_timed_invoke must return True"


def _assert_mode_option_struct_fields(struct: Any, cluster_name: str) -> None:
    # Use __dataclass_fields__ because modeTags uses default_factory and
    # therefore has no class-level attribute (hasattr returns False for it).
    fields = set(struct.__dataclass_fields__.keys())
    assert "label"    in fields, f"{cluster_name}.Structs.ModeOptionStruct missing 'label'"
    assert "mode"     in fields, f"{cluster_name}.Structs.ModeOptionStruct missing 'mode'"
    assert "modeTags" in fields, f"{cluster_name}.Structs.ModeOptionStruct missing 'modeTags'"


def test_mode_option_struct_has_fields() -> None:
    """ModeOptionStruct must have label, mode, modeTags fields in all mode clusters."""
    from chip.clusters.cluster_defs.DishwasherMode import DishwasherMode
    from chip.clusters.cluster_defs.OvenMode import OvenMode

    _assert_mode_option_struct_fields(DishwasherMode.Structs.ModeOptionStruct, "DishwasherMode")
    _assert_mode_option_struct_fields(OvenMode.Structs.ModeOptionStruct, "OvenMode")


def test_wago_window_covering_extension_attributes_exist() -> None:
    """WAGO vendor extension attributes on WindowCovering must be accessible."""
    from chip.clusters import Objects as clusters

    attrs = clusters.WindowCovering.Attributes
    assert attrs.WagoTravelTimeUp.attribute_id == 0x15340001
    assert attrs.WagoTravelTimeDown.attribute_id == 0x15340002
    assert attrs.WagoSlatRotationTime.attribute_id == 0x15340003
    assert attrs.WagoManualMode.attribute_id == 0x15340004
    assert attrs.WagoBlindType.attribute_id == 0x15340005
    assert attrs.WagoTravelTimeUp.cluster_id == 0x0102

    fields = clusters.WindowCovering.__dataclass_fields__
    for name in (
        "wagoTravelTimeUp",
        "wagoTravelTimeDown",
        "wagoSlatRotationTime",
        "wagoManualMode",
        "wagoBlindType",
    ):
        assert name in fields, f"WindowCovering missing '{name}'"

    tags = {
        field.Label: field.Tag for field in clusters.WindowCovering.descriptor.Fields if field.Tag is not None
    }
    assert tags["wagoTravelTimeUp"] == 0x15340001
    assert tags["wagoTravelTimeDown"] == 0x15340002
    assert tags["wagoSlatRotationTime"] == 0x15340003
    assert tags["wagoManualMode"] == 0x15340004
    assert tags["wagoBlindType"] == 0x15340005


def test_aqara_ambient_sensing_clusters():
    """Aqara ambient sensing clusters expose structs, linked responses and signed fields."""
    from chip.tlv import uint
    from matter_server.common.custom_clusters import (
        AqaraAmbientSensingConfigurationCluster,
        AqaraAmbientSensingUnionCluster,
        AqaraOccupantLocationCluster,
    )

    config = AqaraAmbientSensingConfigurationCluster
    assert config.id == 0x115FFC0A
    assert config.Attributes.InstallStatus.attribute_id == 0x0007
    assert config.Attributes.Zones.attribute_id == 0x0010
    assert config.Commands.SetZones.command_id == 0x0A
    assert config.Commands.SetZones.response_type == "SetZonesResponse"
    assert config.Commands.RemoveZone.response_type == "RemoveZoneResponse"

    zone_type = config.Enums.ZoneTypeEnum.kLivingRoom
    zone = config.Structs.AqaraZoneInfoStruct(
        zoneID=uint(1),
        zoneType=zone_type,
        zoneBitmask=b"\x00" * 40,
        zoneProximityDetectionEnable=True,
    )
    decoded = config.Attributes.Zones.FromTagDictOrRawValue(
        [{0: uint(1), 1: uint(zone_type), 2: b"\x00" * 40, 3: True}]
    )
    assert decoded == [zone]
    assert zone.descriptor.GetFieldByLabel("zoneBitmask").Type is bytes

    union = AqaraAmbientSensingUnionCluster
    assert union.id == 0x115FFC0B
    assert union.Attributes.CurrentHumanCount.attribute_id == 0x0002
    assert union.Events.MotionState.event_id == 0
    assert union.Events.HumanExitCountDelta.event_id == 5

    location = AqaraOccupantLocationCluster
    assert location.id == 0x115FFC0C
    assert location.Attributes.ActivityState.attribute_id == 0x0007
    target = location.Structs.AqaraTargetLocationInfoStruct
    assert target.descriptor.GetFieldByLabel("targetXCoordinate").Type is int
    assert target.descriptor.GetFieldByLabel("dynPnts").Type is int
    assert target.descriptor.GetFieldByLabel("mmsPnts").Type is int
    assert target.descriptor.GetFieldByLabel("trackingState").Type is uint
    assert target.descriptor.GetFieldByLabel("targetZoneID").Type == (uint | None)
    event = location.Events.Location(
        location=[
            target(
                targetID=uint(0),
                targetXCoordinate=-5,
                targetYCoordinate=228,
                dynPnts=40,
                mmsPnts=7,
                trackingState=uint(11),
                targetType=location.Enums.TargetTypeEnum.kUnknown,
                targetPosture=location.Enums.PostureEnum.kUnknown,
                targetZoneID=uint(0),
            ),
            target(
                targetID=uint(1),
                targetXCoordinate=10,
                targetYCoordinate=20,
                dynPnts=0,
                mmsPnts=3,
                trackingState=uint(0),
                targetType=location.Enums.TargetTypeEnum.kUnknown,
                targetPosture=location.Enums.PostureEnum.kSuspectedFall,
            ),
        ]
    )
    decoded_event = location.Events.Location.FromTLV(event.ToTLV())
    assert decoded_event.location[0].targetXCoordinate == -5
    assert decoded_event.location[0].dynPnts == 40
    assert decoded_event.location[0].trackingState == 11
    assert decoded_event.location[0].targetZoneID == 0
    assert decoded_event.location[1].targetZoneID is None
    assert decoded_event.location[1].targetPosture == location.Enums.PostureEnum.kSuspectedFall


def test_aqara_lighting_cluster():
    """The Aqara lighting cluster decodes the attribute values a Floor Lamp T1 reports."""
    from chip.clusters.Types import NullValue
    from chip.tlv import uint
    from matter_server.common.custom_clusters import AqaraLightingCluster

    lighting = AqaraLightingCluster
    assert lighting.id == 0x115FFC0F
    assert lighting.Attributes.MaxBrightness.attribute_id == 0x0001
    assert lighting.Attributes.CurrentEffectID.attribute_id == 0x0006
    assert lighting.Attributes.ColorTemperatureMode.attribute_id == 0x0022
    assert lighting.Commands.StartEffect.command_id == 0x00
    assert lighting.Commands.StartEffect.response_type == "StartEffectResponse"
    assert lighting.Commands.RemoveUserDefinedEffects.response_type == "RemoveUserDefinedEffectsResponse"

    labels = lighting.Enums.BuiltInEffectLabelIDEnum
    built_in = lighting.Attributes.BuiltInEffects.FromTagDictOrRawValue([{0: uint(1), 1: uint(18)}])
    assert built_in == [
        lighting.Structs.AqaraBuiltInEffectStruct(effectID=uint(1), builtInEffectLabelID=labels.kReading)
    ]
    assert labels.kUnknownEnumValue not in {label.value for label in labels if label is not labels.kUnknownEnumValue}

    assert lighting.Attributes.CurrentEffectID.FromTagDictOrRawValue(None) is NullValue
    assert lighting.Attributes.UserDefinedEffects.FromTagDictOrRawValue([]) == []
    assert lighting.Attributes.InstallationConfiguration.FromTagDictOrRawValue({}) == (
        lighting.Structs.AqaraInstallationConfigurationStruct()
    )


def test_aqara_lighting_music_sync():
    """Music Sync keeps feature bit 4, attribute IDs 0x0013 to 0x0018 and its effect enum values."""
    from matter_server.common.custom_clusters import AqaraLightingCluster

    lighting = AqaraLightingCluster
    attributes = lighting.Attributes
    assert int(lighting.Bitmaps.Feature.kMusicSync) == 0x10
    assert [
        attributes.EnableMusicSync.attribute_id,
        attributes.SupportedMusicSyncEffects.attribute_id,
        attributes.MusicSyncEffect.attribute_id,
        attributes.MusicSyncSensitivity.attribute_id,
        attributes.MusicSyncColorList.attribute_id,
        attributes.MaxMusicSyncColors.attribute_id,
    ] == list(range(0x0013, 0x0019))

    effects = lighting.Enums.MusicSyncEffectIDEnum
    assert attributes.MusicSyncEffect.FromTagDictOrRawValue(0) == effects.kUndefined
    assert attributes.SupportedMusicSyncEffects.FromTagDictOrRawValue([2, 3]) == [effects.kPulse, effects.kRunning]


def test_signed_custom_cluster_attributes():
    """int32 attributes of decorator-defined clusters are generated as signed ints."""
    from matter_server.common.custom_clusters import (
        DraftElectricalMeasurementCluster,
        ThirdRealityMeteringCluster,
    )

    demand = ThirdRealityMeteringCluster.Attributes.InstantaneousDemand
    assert demand.attribute_type.Type == (int | None)
    power = DraftElectricalMeasurementCluster.Attributes.ActivePower
    assert power.attribute_type.Type == (int | None)


def test_thirdreality_custom_clusters():
    """The ThirdReality PW10 and TL2 clusters keep their ids, attributes and commands."""
    from matter_server.common.custom_clusters import (
        ThirdRealityElectricalPowerResetCluster,
        ThirdRealityProtectSwitchCluster,
        ThirdRealityRadarSensitivityCluster,
        ThirdRealityTimerCluster,
        ThirdRealityTimerZoneCluster,
    )

    reset = ThirdRealityElectricalPowerResetCluster
    assert reset.id == 0x1407FC21
    assert reset.Commands.Reset.command_id == 0x00

    protect = ThirdRealityProtectSwitchCluster
    assert protect.id == 0x1407FC22
    assert protect.Attributes.ProtectSwitch.attribute_id == 0x0000
    assert [
        protect.Commands.Off.command_id,
        protect.Commands.On.command_id,
        protect.Commands.Toggle.command_id,
    ] == [0x00, 0x01, 0x02]

    zone = ThirdRealityTimerZoneCluster
    assert zone.id == 0x1407FC05
    assert [
        zone.Attributes.TimeZone.attribute_id,
        zone.Attributes.SyncEnabled.attribute_id,
        zone.Attributes.DSTEnabled.attribute_id,
    ] == [0x0000, 0x0001, 0x0002]

    radar = ThirdRealityRadarSensitivityCluster
    assert radar.id == 0x1407FC06
    assert [
        radar.Attributes.SensitivityLevel.attribute_id,
        radar.Attributes.MotionSensitivity.attribute_id,
        radar.Attributes.PresenceSensitivity.attribute_id,
        radar.Attributes.ExitPresence.attribute_id,
    ] == [0xF002, 0xF004, 0xF005, 0xF006]

    timer = ThirdRealityTimerCluster
    assert timer.id == 0x1407FC07
    assert [
        timer.Attributes.SetTime.attribute_id,
        timer.Attributes.TimeRemaining.attribute_id,
        timer.Attributes.TimerState.attribute_id,
    ] == [0x0000, 0x0001, 0x0002]
    assert [timer.Commands.SetTimer.command_id, timer.Commands.AddTime.command_id] == [0x00, 0x02]

    from chip.tlv import uint

    assert timer.Commands.SetTimer(newTime=uint(60)).newTime == 60
    assert timer.Commands.AddTime(additionalTime=uint(30)).additionalTime == 30
