'use strict';

const Homey = require('homey');
const { isPaused, getTime } = require('../../lib/apslib');
const { setCapabilities } = require('../../lib/setECUcapabilities');
const ECU_connector = require('./ecu_connector');
const { changeSettings, sendNotification } = require('../../lib/changeSettings');

let buffer = '';
let peak_power = 0;
let maxPossiblePower = 20000;
let lastPower = 0;
let ECU_query = 'APS1100160001'; // ECU command to get ECU data like inverter count, power for the day and firmware version
let Inverter_query = 'APS1100280002'; // ECU command to get inverter voltage, temperature, # online and other data
let ECUbuffer = null;
let InverterBuffer = null;


module.exports = class MyECU extends Homey.Device {

  async onInit() {
    console.log('ECU initializing');

    try {

      console.log("Initializing ECU");
      await setCapabilities.call(this);
      await this.getAppSettings();

      this.ECU_address = await this.homey.settings.get('ECU_address') ?? '';
      this.ECU_ID = await this.homey.settings.get('ECU_ID') ?? '';
      this.invertersOnline = 0;
      //this.pause_by_flowcard = await this.getSetting('pause_by_flowcard');
      // this.pauseStartStr = await this.getSetting('pause_start');
      // this.pauseEndStr = await this.getSetting('pause_end');
      // this.pollingInterval = await this.getSetting('poll_interval');
      this.PollingActive = true;


      await this.setCapabilityValue("peak_power", null);

      this.homey.flow.getConditionCard('All_Inverters_Online').registerRunListener(async (args) => {
        console.log('invertersOnline:', this.invertersOnline, ' args.amountonline:', args.amountonline);
        return this.invertersOnline >= args.amountonline;
      })

      this.homey.flow.getActionCard('polling_pause_ECU').registerRunListener(() => {
        console.log('Flowcard polling_pause_ECU triggered');
        this.PollingActive = false;
      });

      this.homey.flow.getActionCard('polling_start_ECU').registerRunListener(() => {
        console.log('Flowcard polling_start_ECU triggered');
        this.PollingActive = true;
      });

      this.homey.flow.getConditionCard('ECU_polling_active').registerRunListener(() => {
        console.log("Get condition card ECU_polling_active, result:", this.PollingActive);
        return this.PollingActive;
      })

      //console.log("Get ECU pause, start and interval");
      // Normalize settings: trim strings and provide safe defaults when empty
      // {
      //   const s = await this.homey.settings.get('pause_start');
      //   this.pauseStartStr = (typeof s === 'string' && s.trim() !== '') ? s.trim() : '23:00';
      // }
      // {
      //   const e = await this.homey.settings.get('pause_end');
      //   this.pauseEndStr = (typeof e === 'string' && e.trim() !== '') ? e.trim() : '05:00';
      // }

      // {
      //   const p = await this.homey.settings.get('poll_interval');
      //   const pi = Number.parseInt(p, 10);
      //   this.pollingInterval = Number.isInteger(pi) ? pi : 5;
      //   if (isNaN(this.pollingInterval) || this.pollingInterval < 1) { this.pollingInterval = 5; }
      // }

      console.log("Getting firmware and # of inverters")
      await this.getFirmwareAndInverters(await this.getECUbuffer());

      //Checks the time every 10 minutes and calls datareset
      console.log("Interval set");
      this.dataTimer = this.homey.setInterval(() => { this.datareset(); }, 10 * 60 * 1000);

      // Get data and repeat
      this.pollTimer = this.homey.setTimeout(() => this.pollLoop(), this.pollingInterval * 60 * 1000);
      this.pollLoop();

      const settings = this.getSettings();
      console.log('Alle settings voor ECU:', settings);

      console.log('ECU has been initialized');
      console.log('');

    } catch (err) {
      console.log(`Error initializing ECU: ${err.message}`);
    }
  };

  getAppSettings = async () => {
    const storedPauseStartStr = this.getStoreValue('pause_start');
    const storedPauseEndStr = this.getStoreValue('pause_end');
    const storedPollingInterval = this.getStoreValue('poll_interval');
    const storedPauseByFlowcard = this.getStoreValue('pause_by_flowcard');

    if (storedPauseStartStr === null || storedPauseStartStr === undefined) {
      this.pauseStartStr = '23:00';
      // this.setStoreValue('pause_start', this.pauseStartStr);
    } else {
      this.pauseStartStr = storedPauseStartStr;
    }

    if (storedPauseEndStr === null || storedPauseEndStr === undefined) {
      this.pauseEndStr = '05:00';
      //await this.setStoreValue('pause_end', this.pauseEndStr);
    } else {
      this.pauseEndStr = storedPauseEndStr;
    }

    if (storedPollingInterval === null || storedPollingInterval === undefined) {
      this.pollingInterval = 5;
      //await this.setStoreValue('poll_interval', this.pollingInterval);
    } else {
      this.pollingInterval = storedPollingInterval;
    }

    if (storedPauseByFlowcard === null || storedPauseByFlowcard === undefined) {
      this.pause_by_flowcard = false;
      //await this.setStoreValue('pause_by_flowcard', this.pause_by_flowcard);
    } else {
      this.pause_by_flowcard = storedPauseByFlowcard;
    }

    this.storeAppValues;
  }

  storeAppValues = async () => {
    await this.setStoreValue('pause_start', this.pauseStartStr);
    await this.setStoreValue('pause_end', this.pauseEndStr);
    await this.setStoreValue('poll_interval', this.pollingInterval);
    await this.setStoreValue('pause_by_flowcard', this.pause_by_flowcard);
  }


  getInverterBuffer = async () => {
    console.log('');
    console.log('Getting inverter buffer data');
    try {
      buffer = await this.getECUdata(Inverter_query, this.ECU_ID, this.ECU_address);
      console.log('Type of buffer:', typeof (buffer));
      if (buffer != null) {
        this.hexdumpall(buffer);
        return buffer;
      } else {
        console.log('No valid buffer received from ECU.');
        return null;
      }
    } catch (err) {
      console.log(`❌ Error in getInverterBufferData: ${err.message}`);
      return null;
    }
  };


  getECUbuffer = async () => {
    console.log('');
    console.log('Getting ECU buffer data from IP ', this.ECU_address);
    try {
      buffer = await this.getECUdata(ECU_query, '', this.ECU_address);
      console.log('Type of buffer:', typeof (buffer));
      if (buffer != null) {
        this.hexdumpall(buffer);
        return buffer;
      } else {
        console.log('No valid buffer received from ECU.');
        return null;
      }
    } catch (err) {
      console.log(`❌ Error in getECUbufferData: ${err.message}`);
      return null;
    }
  };

  getInverterdata = async (buffer) => {
    console.log('');
    console.log('Getting inverter data');

    try {
      let totalVoltage = 0;
      let totalTemperature = 0;
      let totalRecords = 0;
      const payload = buffer.subarray(16, 194); // The relevant data
      const blockSize = 21; //Number of bytes per inverter

      //Get data from the response
      for (let i = 0; i < payload.length; i += blockSize) {

        const baseOffset = 5; // Start of first record
        const recordStart = baseOffset + (i + blockSize);
        const volt = parseInt(InverterBuffer[recordStart + 16], 10); // Voltage byte in record
        const temp = (InverterBuffer[recordStart + 11] << 8 | InverterBuffer[recordStart + 12]) - 100;
        const online = parseInt(InverterBuffer[recordStart + 6], 10);

        if (online == 1) {
          totalVoltage += volt;
          totalTemperature += temp;
          totalRecords++;
        }
      }

      const averageVoltage = totalVoltage / totalRecords;
      const averageTemp = totalTemperature / totalRecords;
      const strVoltage = averageVoltage.toFixed(0); // Round to whole numbers
      const numVoltage = parseInt(strVoltage); // Make it a number, toFixed returns a string
      console.log('');
      console.log(`Average of voltage: ${averageVoltage.toFixed(0)}V`);
      console.log(`Average of temperature: ${averageTemp.toFixed(1)}°C`);

      //Push data to app
      await this.setCapabilityValue("measure_voltage", numVoltage);
      await this.setCapabilityValue("measure_temperature", averageTemp);

    } catch (err) {
      console.log(`❌ Error in getInverterdata: ${err.message}`);
    }
  };


  async getPowerData(buffer) {
    console.log('Getting powerdata');
    const ECU_power_changed = this.homey.flow.getDeviceTriggerCard("ECU_power_changed");

    try {

      const currentPower = ((buffer[31] << 24) | (buffer[32] << 16) | (buffer[33] << 8) | buffer[34]) >>> 0;
      const todaysEnergy = (((buffer[35] << 24) | (buffer[36] << 16) | (buffer[37] << 8) | buffer[38]) >>> 0) / 100;
      const lifetimeEnergy = (((buffer[27] << 24) | (buffer[28] << 16) | (buffer[29] << 8) | buffer[30]) >>> 0) / 10;

      this.invertersOnline = parseInt(buffer[49], 10);
      console.log('currentPower', currentPower);
      console.log('todaysEnergy', todaysEnergy);
      console.log('lifetime energy', lifetimeEnergy);
      console.log('Inverters online', this.invertersOnline, '\n');

      if (currentPower > peak_power && currentPower <= maxPossiblePower) {
        peak_power = currentPower;
      }
      console.log('Peak power', peak_power);

      if (currentPower > maxPossiblePower) {
        await sendNotification.call(this, `Unrealistic power value (${currentPower} kW). 
                 Probably a communication error. ECU response: ${buffer}`);
      } else { await this.setCapabilityValue("measure_power", currentPower); }


      await this.setCapabilityValue("meter_power.lifetime", lifetimeEnergy);
      await this.setCapabilityValue("meter_power.exported", todaysEnergy);
      await this.setCapabilityValue("inverters_online", String(this.invertersOnline) + "/" + String(this.invertersPresent));
      await this.setCapabilityValue("peak_power", peak_power);
      if (this.invertersOnline == 0) {
        // await this.setCapabilityValue("measure_power", null);
        // await this.setCapabilityValue("measure_voltage", null);
        // await this.setCapabilityValue("measure_temperature", null);
        const rstCapabilities = [
          "measure power",
          "measure_voltage",
          "measure_temperature"
        ]
        this.setCapabilitiesToNull(rstCapabilities);
      }

      if (lastPower !== currentPower) {
        console.log('Power changed from', lastPower, 'to', currentPower);
        await ECU_power_changed.trigger(this, { "new_power": currentPower });
        lastPower = currentPower
      }
    } catch (err) {
      console.log(`❌ Error in getPowerData: ${err.message}`);
    }
  };

  async onAdded() {
    this.log('ECU has been added');
  }

  async onSettings({ oldSettings, newSettings, changedKeys }) {
    try {
      this.log('ECU settings were changed');
      console.log('🔧 Old settings:', oldSettings);
      console.log('🆕 New settings:', newSettings);
      console.log('🔑 Changed keys:', changedKeys);

      const updatedSettings = await changeSettings.call(this, oldSettings, newSettings, changedKeys);
      this.storeAppValues;

      //Restart polling to reflect changes
      setImmediate(async () => {
        try {
          await this.pollLoop();
        } catch (err) {
          this.error('Error restarting pollLoop:', err);
        }
      });

      return updatedSettings;

    } catch (err) {
      console.log(`❌ Error in onSettings: ${err.message}`);
      throw err;
    }
  }


  async getFirmwareAndInverters(buffer) {
    try {
      const sliced = Buffer.concat([buffer.subarray(59, 60), buffer.subarray(61, 67)]); // Bytes 60 and 62-66 for firmware version
      this.firmware = sliced.toString('utf8');
      if (this.firmware == null) {
        throw new Error("❗ Failed to get firmware from buffer.");
      }
      this.invertersPresent = (buffer[46] << 8) | buffer[47];
      if (isNaN(this.invertersPresent)) {
        throw new Error("❗ Failed to parse inverter count from ECU buffer.");
      }

    } catch (err) {
      const ECU_error = this.homey.flow.getDeviceTriggerCard("ECU_error")
      console.error(`❌ Error getting firmware and inverter count: ${err.message}`);

      if (typeof err.message === "string") {
        await ECU_error.trigger(this, { error_message: err.message });
      } return null;
    }
    console.log('Number of inverters:', this.invertersPresent);
    console.log('Firmware version:', this.firmware, '\n');
    await this.setSettings({ 'ECU_firmware': this.firmware });
  };

  async hexdumpall(buffer) {
    let lineOutput = ''
    try {
      if (!Buffer.isBuffer(buffer)) {
        throw new TypeError("❗ Invalid input: expected a Buffer.");
      }
      // 📄 Clean hexdump with ASCII representation
      for (let i = 0; i < buffer.length; i += 21) {
        const block = buffer.subarray(i, i + 21);
        const hex = [...block].map(b => b.toString(16).padStart(2, '0')).join(' ');
        const ascii = [...block].map(b => {
          const char = String.fromCharCode(b);
          return b >= 32 && b <= 126 ? char : '.';
        }).join('');

        lineOutput = lineOutput + (i.toString().padStart(4, '0') + '  ' + hex.padEnd(47) + '  ' + ascii + '\n');
      }
      console.log(lineOutput);
      return lineOutput;
    } catch (err) {
      console.error(`❌ Error in hexdumpall: ${err.message}`);
    }
  };

  async getECUdata(command, ECU_ID, ECU_address) {
    try {
      const ECU_command = command + ECU_ID + 'END\n';
      const ECU_connection = new ECU_connector();
      const ecudata = await ECU_connection.fetchData(ECU_address, ECU_command);
      console.log('getECUdata result from IP ', ECU_address, " : ", ecudata);
      if (!ecudata || !ecudata.data) {
        console.log('❗ No valid data received from ECU.');
        return null;
      }
      const buffer = Buffer.from(ecudata.data);
      return buffer;
    } catch (error) {
      console.log("❗ Error in retreiving ECU-data:");
      console.log("Type return from ECU:", (typeof (buffer)));
      console.log("Buffer :", buffer);
      console.log(`Error message: ${error.message} , ${this.homey.__("ECU_connection_failure ")}`);
      const ECU_error = this.homey.flow.getDeviceTriggerCard("ECU_error");
      if (error.message === 'connectionError' || error.message === 'timeoutError') {
        if (typeof error.message === "string") {
          console.log("Triggering ECU_error flow");
          await ECU_error.trigger(this, { "error_message": this.homey.__("ECU_connection_failure ") });
        }
      }
      return null;
    }
  };

  async pollLoop() {
    try {

      if (!isPaused(
        this.pauseStartStr,
        this.pauseEndStr,
        this.pollingInterval,
        this.pause_by_flowcard,
        this.PollingActive, this.homey, "ECU")) {

        console.log('Polling active, getting data from ECU'),
          InverterBuffer = await this.getInverterBuffer()

        if (InverterBuffer != null) {
          await this.getInverterdata(InverterBuffer)
          await this.sleep(2000);
          ECUbuffer = await this.getECUbuffer()
        }

        if (ECUbuffer != null) {
          await this.getPowerData(ECUbuffer),
            await this.getFirmwareAndInverters(ECUbuffer)
        }

      } else {
        console.log('⏸️ Polling is paused currently.');
        const rstCapabilities = [
          "measure_power",
          "peak_power",
          "measure_voltage",
          "measure_temperature",
          "inverters_online",
        ];
        this.setCapabilitiesToNull(rstCapabilities);
      }
    } catch (err) {
      console.log(`❌ Error in pollLoop: ${err.message}`);
    };
  }



  async datareset() {
    try {
      const time = getTime(this.homey);
      const hour = parseInt(time.split(':')[0]);
      //if (hour === 0 || hour === "00") { // Reset data aftermidnight
      if (hour >= 0 && hour < 2) { // Reset data aftermidnight
        console.log("Data reset");
        const rstCapabilities = [
          "measure_power",
          "peak_power",
          "meter_power.exported",
          "measure_voltage",
          "measure_temperature",
          "inverters_online",
        ];

        this.setCapabilitiesToNull(rstCapabilities);
        //await this.setCapabilityValue("peak_power", null); // Does only need to be reset after midnight
        // const rstCapabilities = [
        //   "measure_power",
        //   "peak_power",
        //   "meter_power.exported",
        //   "measure_voltage",
        //   "measure_temperature",
        //   "inverters_online",
        // ];

        //   for (const capability of rstCapabilities) {
        //     await this.setCapabilityValue(capability, null);
        //   }

        // await this.setCapabilityValue("meter_power.exported", null);
        // await this.setCapabilityValue("measure_voltage", null);
        // await this.setCapabilityValue("measure_temperature", null);
        // await this.setCapabilityValue("inverters_online", null);  
      }
    } catch (err) {
      console.log(`❌ Error in datareset: ${err.message}`);
    }
  };

  async setCapabilitiesToNull(rstCapabilities) {
    // const rstCapabilities = [
    //   "measure_power",
    //   "meter_power.exported",
    //   "measure_voltage",
    //   "measure_temperature",
    //   "inverters_online",
    // ];

    try {
      for (const capability of rstCapabilities) {
        await this.setCapabilityValue(capability, null);
      }
    }
    catch (error) {
      console.log("Error resetting ECU capabilities:", error);
    }
  }



  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  };

  async onRenamed() {
    this.log('ECU was renamed to ', this.getName());
  };

  async onDeleted() {
    this.log('ECU has been deleted');
    this.homey.clearTimeout(this.pollTimer);
    this.homey.clearInterval(this.dataTimer);
    this.destroy();
  };
}
