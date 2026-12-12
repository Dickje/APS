'use strict';

const Homey = require('homey');
const MyApi = require('./api');

module.exports = class MyDriver extends Homey.Driver {

  async onInit() { this.log('Solarpanels driver has been initialized'); }

  async onPair(session) {
    let devices = '';

    session.setHandler("keys_entered", async (data) => {
      this.log("Api credentials received");

      // Get the entered keys
      const { apiKey, apiSecret, sid } = data;
      this.homey.settings.set("apiKey", apiKey);
      this.homey.settings.set("apiSecret", apiSecret);
      this.homey.settings.set("sid", sid);

      console.log('Pairing...')
    })


    session.setHandler("list_devices", async () => {
      this.homey.log("Listing devices");
      var sid = '';
      var apiKey = '';
      var apiSecret = '';

      sid = this.homey.settings.get("sid");
      apiKey = this.homey.settings.get("apiKey");
      apiSecret = this.homey.settings.get("apiSecret");


      const pairApi = new MyApi;
      const returndata = await pairApi.fetchData('/user/api/v2/systems/details/' + sid, ''
        , 'GET', apiKey, apiSecret);
      console.log(returndata);
      if (returndata == null) {
        throw new Error("No data received from API, please check your credentials");
      }
      if (returndata.code == 2005) {
        throw new Error("API call rejected, max API calls are reached");
      }

      devices =
      {
        name: 'APsystems web API',
        data: { sid },
        store: {
          installdate: returndata.data.create_date,
          capacity: returndata.data.capacity,
          ecu_id: returndata.data.ecu[0],
          apiKey,
          apiSecret,
          sid
        }
      }

      this.homey.settings.set("eid", String(devices.store.ecu_id));
      return [devices]
    } 
    )
  }

  async onRepair(repairsession, device) {

    repairsession.setHandler("keys_entered", async (repairdata) => {
      this.log("Api credentials received");

      const { repairapiKey, repairapiSecret, repairsid } = repairdata;
      await device.setStoreValue("apiKey", repairapiKey);
      await device.setStoreValue("apiSecret", repairapiSecret);
      await device.setStoreValue("sid", repairsid);
      this.log("Solarpanels device credentials updated");
    });
  }

}
