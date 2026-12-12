const EZ1_CAPABILITIES = [
    "total_energy",
    "measure_power",
    "alarm_offgrid",
    "alarm_isce1",
    "alarm_isce2",
    "alarm_oe",
    "meter_power",
    "EZ1_status",
    "set_DevicePower",
];

async function setCapabilities() {
    try {
        for (const capability of EZ1_CAPABILITIES) {
            if (!this.hasCapability(capability)) {
                await this.addCapability(capability);
                await this.setCapabilityOptions(capability, {});
            }
        }

        console.log("EZ1 capabilities are set.");
    } catch (error) {
        console.log("Error setting EZ1 capabilities:", error);
    }
}

module.exports = { EZ1_CAPABILITIES, setCapabilities };