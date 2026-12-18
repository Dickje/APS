'use strict';

const Homey = require('homey');
const MyApi = require('./api');
const { setCapabilities } = require('../../lib/setWebAPIcapabilities');
const { isPaused, getTime } = require('../../lib/apslib');
const { changeSettings } = require('../../lib/changeSettings');

module.exports = class MyWebApi extends Homey.Device {

  /**
   * onInit is called when the device is initialized.
   */
  async onInit() {
    try {
      console.log('Initializing solarpanel');

      await setCapabilities.call(this)

      console.log('Solarpanel has been initialized');

      await this.getAppSettings();

      this.homey.flow.getConditionCard('WEB_polling_active').registerRunListener(async () => {
        return this.PollingActive;
      })

      this.homey.flow.getActionCard('polling_pause_panel').registerRunListener(async () => {
        console.log('Flowcard polling_pause_panel triggered');
        this.PollingActive = false;
      });

      this.homey.flow.getActionCard('polling_start_panel').registerRunListener(async () => {
        console.log('Flowcard polling_start_panel triggered');
        this.PollingActive = true;
      });

      this.homey.flow.getActionCard('polling_reset').registerRunListener(async () => {
        console.log('Flowcard pollingcounter_reset');
        this.polling_counter = 0;
        await this.setStoreValue('measure_polling', this.polling_counter);
      });

      // this.energyToken = await this.homey.flow.createToken("energy_token", {
      //   type: "number",
      //   title: "Produced energy"
      // })

      this.polling_counter = await this.getStoreValue('measure_polling');
      if (this.polling_counter === undefined) {
        this.polling_counter = 1;
      }
      const settings = this.getSettings();
      console.log('Alle settings voor WEB:', settings);

      this.homey.setInterval(() => { this.datareset(); }, 10 * 60 * 1000);

      this.pollLoop(); // Get data and repeat
    } catch (error) {
      console.log("Error initializing device", error);
    }

  }

  getAppSettings = async () => {
    console.log('Getting app settings for', this.getName())
    const storedPauseStartStr = this.getStoreValue('pause_start');
    const storedPauseEndStr = this.getStoreValue('pause_end');
    const storedPollingInterval = this.getStoreValue('poll_interval');
    const storedPauseByFlowcard = this.getStoreValue('pause_by_flowcard');

    // Getsetting used, to be backwards compatible
    this.pauseStartStr = storedPauseStartStr ?? await this.homey.settings.get('pause_start') ?? '23:00';
    this.pauseEndStr = storedPauseEndStr ?? await this.homey.settings.get('pause_end') ?? '05:00';
    this.pollingInterval = storedPollingInterval ?? await this.homey.settings.get('poll_interval') ?? 30;
    this.pause_by_flowcard = storedPauseByFlowcard ?? await this.getSetting('pause_by_flowcard') ?? false;
    this.PollingActive = true;

    this.storeAppValues;
  }

  storeAppValues = async () => {
    await this.setStoreValue('pause_start', this.pauseStartStr);
    await this.setStoreValue('pause_end', this.pauseEndStr);
    await this.setStoreValue('poll_interval', this.pollingInterval);
    await this.setStoreValue('pause_by_flowcard', this.pause_by_flowcard);
  }

  async getTodaysEnergy() {
    console.log('Get todays energy called');

    try {
      const sid = this.getStoreValue("sid") ?? this.homey.settings.get("sid");
      const apiKey = this.getStoreValue("apiKey") ?? this.homey.settings.get("apiKey");
      const apiSecret = this.getStoreValue("apiSecret") ?? this.homey.settings.get("apiSecret");

      const DeviceApi = new MyApi;
      const ApiResult = await DeviceApi.fetchData('/user/api/v2/systems/summary/' + sid, ' ', 'GET', apiKey, apiSecret);

      const total_energy = ApiResult.data.lifetime / 1000;
      const year_energy = ApiResult.data.year * 1;
      const month_energy = ApiResult.data.month * 1;
      const meter_todays_energy = ApiResult.data.today * 1;
      //await this.energyToken.setValue(meter_todays_energy);

      console.log('vandaag', meter_todays_energy);

      this.polling_counter = await this.getStoreValue('measure_polling');

      await this.setCapabilityValue("total_energy", Math.round(100 * total_energy) / 100);
      await this.setCapabilityValue("year_energy", Math.round(year_energy));
      await this.setCapabilityValue("month_energy", Math.round(100 * month_energy) / 100);
      await this.setCapabilityValue("meter_power", Math.round(100 * meter_todays_energy) / 100);
      await this.setCapabilityValue("measure_polling", this.polling_counter);

      console.log('Solarpanel data updated', '\n');

    } catch (error) {
      console.log('Error fetching todays energy:', error.message);

      let errorDetails;
      try {
        errorDetails = JSON.parse(error.message);
      } catch (parseError) {
        errorDetails = { message: error.message, code: null };
      }
      const API_error = this.homey.flow.getDeviceTriggerCard('API_call_rejected')
      if (errorDetails.message === 'API call rejected') {
        console.log('Triggering API call rejected flow card');
        const errorMessage = this.homey.__('API call rejected');
        await API_error.trigger(this, { 'API_return_code': errorDetails.code, 'API_return_message': errorMessage });
      }
    };
  }

  async datareset() {
    try {
      const time = getTime(this.homey);
      const hour = parseInt(time.split(':')[0]);
      if (hour >= 0 && hour < 2) { // Reset data aftermidnight
        console.log("Data reset");

        await this.setCapabilityValue("meter_power", null);

        //await this.energyToken.setValue(null);
      }
    } catch (err) {
      console.log(`❌ Error in datareset: ${err.message}`);
    }
  };

  async onAdded() {
    this.log('Solarpanel has been added');
  }

  async onSettings({ oldSettings, newSettings, changedKeys }) {
    try {
      console.log('Solarpanel settings where changed');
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
      //   await this.setSettings({
      //   pause_start: pauseStartStr,
      //   pause_end: pauseEndStr,
      //   poll_interval: pollingInterval,
      //   pause_by_flowcard: pause_by_flowcard
      // })

      // Combine all messages into a single return value
      //Promise.resolve().then(() => this.onInit()); // To prevent that setSettings is still running when callin onInit
      return updatedSettings;

    } catch (err) {
      console.log(`❌ Error in onSettings: ${err.message}`);
      throw err;
    }

  }

  async onRenamed(name) {
    this.log('Solarpanel was renamed to ', name);
  }

  async onDeleted() {
    this.log('Solarpanel has been deleted');
    this.homey.clearTimeout;
    this.homey.clearInterval;
    this.destroy();
  }

  async pollLoop() {
    try {

      // this.pause_by_flowcard = this.getSetting('pause_by_flowcard');
      const deviceName = this.getName();
      if (!isPaused(this.pauseStartStr, this.pauseEndStr, this.pause_by_flowcard, this.PollingActive, this.homey, deviceName)) {
        console.log(`⏸️ Web polling paused between ${this.pauseStartStr} and ${this.pauseEndStr}.`);
        await Promise.all([
          console.log('Polling active, getting data from web API'),
          await this.getTodaysEnergy(),
          this.polling_counter = this.polling_counter + 1,
          await this.setStoreValue('measure_polling', this.polling_counter)
        ]);
      }
    } finally {
      this.pollingInterval = parseInt(this.getSetting('poll_interval'));
      console.log(`⏸️ Polling on web is running at an interval of ${this.pollingInterval} minutes`);
      this.homey.setTimeout(() => this.pollLoop(), this.pollingInterval * 60 * 1000);
    }
  } catch(err) {
    console.log(`❌ Error in pollLoop: ${err.message}`);
  };

}