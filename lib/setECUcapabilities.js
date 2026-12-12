const ECU_CAPABILITIES = [
    "measure_power",
    "peak_power",
    "meter_power.lifetime",
    "meter_power.exported",
    "measure_voltage",
    "measure_temperature",
    "inverters_online",
    "polling_active"
];

async function setCapabilities() {
    console.log("Setting capabilities");
    try {
        for (const capability of ECU_CAPABILITIES) {
            if (!this.hasCapability(capability)) {
                await this.addCapability(capability);
                await this.setCapabilityOptions(capability, {});
            }
        }

        console.log("ECU capabilities are set.");
    } catch (error) {
        console.log("Error setting ECU capabilities:", error);
    }
}

module.exports = { ECU_CAPABILITIES, setCapabilities };