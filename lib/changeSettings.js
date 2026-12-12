const { isValidTimeFormat } = require('./apslib');

function sendNotification(message, substitute_1, substitute_2) {
  return this.homey.notifications.createNotification({
    excerpt: this.homey.__(message, { setting: substitute_1, value: substitute_2 }),
  }).catch(err => this.error('Notification error:', err));
}

async function changeSettings(oldSettings, newSettings, changedKeys){

  console.log('🔧 Old settings:', oldSettings);
  console.log('🆕 New settings:', newSettings);
  console.log('🔑 Changed keys:', changedKeys);

  const updatedSettings = { ...newSettings };

    for (const key of changedKeys) {
      let value = newSettings[key];

       if (key === 'ECU_ID') {
          const isValidECU_ID = /^\d{12}$/.test(value);
          if (!isValidECU_ID) {
            throw new Error(this.homey.__("ECU_ID_invalid"));
          }
          await sendNotification.call(this, "ECU_ID_saved", undefined, value)
          updatedSettings['ECU_ID'] = value;
        }

      if (key === 'ECU_address') {
        // Normaliseer het IP-adres
        const normalizedIP = value.split('.').map(Number).join('.');
        const isValidIP = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(normalizedIP);
        
        if (!isValidIP) {
          throw new Error('❌ ' + this.homey.__("IP_address_invalid"));
        }
        await sendNotification.call(this, "IP_address_saved", this.getName(), value);
        updatedSettings['ECU_address'] = normalizedIP;
      }

      if (key === 'pause_by_flowcard') {
        this.pause_by_flowcard = value; 
        if (value) {await sendNotification.call(this, "pause_by_flowcard_true", this.getName());}
        if (!value) {await sendNotification.call(this, "pause_by_flowcard_false", this.getName());}
        updatedSettings['pause_by_flowcard'] = value;
      }
      
      if (key === 'pause_start') {
        if (!isValidTimeFormat(value)) {
          throw new Error(this.homey.__("Pause_start_incorrect"));
        }
        this.pauseStartStr = value.trim();
        await sendNotification.call(this, "Pause_start_changed", this.getName(), value);
        updatedSettings['pause_start'] = this.pauseStartStr;
      }

      if (key === 'pause_end') {
        if (!isValidTimeFormat(value)) {
          throw new Error(this.homey.__("Pause_end_incorrect"));
        }
        this.pauseEndStr = value.trim();
        await sendNotification.call(this, "Pause_end_changed", this.getName(), value);
        updatedSettings['pause_end'] = this.pauseEndStr;
      }

      if (key === 'poll_interval') {
      const pollingIntervalnum = Number(value);
        if (Number.isInteger(pollingIntervalnum) && pollingIntervalnum > 0 && pollingIntervalnum < 61) {
         
          if (pollingIntervalnum < 5) {
            await this.setWarning(this.homey.__("polling_too_fast"));
          } else {
            await this.unsetWarning();
          }
          await sendNotification.call(this, "Polling_interval_changed", this.getName(), value);
          updatedSettings['poll_interval'] = pollingIntervalnum;
        } else {
          throw new Error(this.homey.__("Polling_interval_incorrect"));
        }
      }

    if (key === 'set_DevicePower') {
        this.maxPower = value; // Blijf string
        const maxPowerNum = Number(value); // Converteer voor validatie
        if (isNaN(maxPowerNum)) {
          throw new Error(this.homey.__("Input_is_no_number"));
        }
        console.log(`Attempting to set device power to ${value}W  (min: ${this.minDevicePower}W, max: ${this.maxDevicePower}W)`);
        if (!Number.isInteger(maxPowerNum) || maxPowerNum <= this.minDevicePower || maxPowerNum >= this.maxDevicePower) {
          throw new Error(this.homey.__("maxDevicePower_incorrect", { min: this.minDevicePower, max: this.maxDevicePower }));
        }
        await sendNotification.call(this, "Polling_interval_changed", this.getName(), this.maxPower);
        updatedSettings['set_DevicePower'] = this.maxPower;
      }

    }

  return updatedSettings;
} 

module.exports = { changeSettings,sendNotification };