const ECU_CAPABILITIES = [
    "measure_power",
    "peak_power",
    "meter_power.lifetime",
    "meter_power.exported",
    "measure_voltage",
    "measure_temperature",
    "inverters_online",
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


    
// async function setCapabilities() {    
//     try {
//     // Current power
//     if (!this.hasCapability("measure_power")) {
//     await this.addCapability("measure_power");
//     await this.setCapabilityOptions("measure_power", {});
//     }

//     // Temperature
//     if (!this.hasCapability("measure_temperature")) {
//     await this.addCapability("measure_temperature");
//     await this.setCapabilityOptions("measure_temperature", {});
//     }
//     // Voltage
//     if (!this.hasCapability("measure_voltage")) {
//     await this.addCapability("measure_voltage");
//     await this.setCapabilityOptions("measure_voltage", {});
//     }
//     // Energy in kWh
//     if (!this.hasCapability("meter_power.exported")) {
//     await this.addCapability("meter_power.exported");
//     await this.setCapabilityOptions("meter_power.exported", {});
//     }

//     // Number of inverters online for insights
//     if (!this.hasCapability("inverters_online")) {
//     await this.addCapability("inverters_online");
//     await this.setCapabilityOptions("inverters_online", {});
//     }

//     console.log("ECU capabilities are set.");
//     } catch (error) { console.log("Error setting ECU capabilities:", error); }      
// }

module.exports = { ECU_CAPABILITIES, setCapabilities };