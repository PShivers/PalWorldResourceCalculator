// -----------
// import json
import inventory from "../JSON/inventory.js";
import resources from "../JSON/resources.js";
import queue from "../JSON/queue.js";
import favorites from "../JSON/favorites.js";

// ------------------------
// import Clipboard handler
import ClipboardHandler from "./ClipboardHandler.js";

// ------------------------
// import Storage handler
import { QUEUE_STORAGE_KEY, INVENTORY_STORAGE_KEY, loadFromStorage } from "./StorageHandler.js";


// -----------------------------
export default class JsonHandler
{
    constructor()
    {
        this.inventory = inventory;
        this.resources = resources;
        this.applyStoredInventory();
        this.queue = this.loadQueue(queue);
        this.favorites = favorites;
        this.Clipboard = new ClipboardHandler();
        this.Clipboard.init(); // async checks for clipboard permissions
        this.resourceGroups = ["all", "craft", "food", "meds", "tech", "build", "armor", "weapons", "ammo", "spheres"];
    }
    // end constructor


    /**
     * Overlay any inventory values persisted in localStorage onto this.resources.
     * Storage holds a sparse {id: qty} map of only non-zero values.
     *
     * @return {undefined}
     */
    applyStoredInventory()
    {
        const isValidInventoryMap = (parsed) => parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        const storedInventory = loadFromStorage(INVENTORY_STORAGE_KEY, {}, isValidInventoryMap);

        for (const [ID, qty] of Object.entries(storedInventory))
        {
            if (this.resources[ID] !== undefined) { this.resources[ID].inventory = qty; }
        }
    }
    // end applyStoredInventory()


    /**
     * Build the initial queue: prefer a persisted localStorage queue (an ordered
     * array of {id, quota}), falling back to the static seed (legacy {id: quota}
     * object, converted to the same array shape) if nothing is stored yet.
     * Any stored entry referencing a resource ID that no longer exists is dropped.
     *
     * @param {Object} seed The statically-imported queue.js default export.
     * @return {Array}
     */
    loadQueue(seed)
    {
        const seedAsArray = Object.entries(seed).map(([id, quota]) => ({ id, quota }));

        const isValidQueue = (parsed) => Array.isArray(parsed) &&
            parsed.every((entry) => entry && typeof entry === 'object' &&
                (typeof entry.id === 'string' || typeof entry.id === 'number') &&
                typeof entry.quota === 'number');

        const storedQueue = loadFromStorage(QUEUE_STORAGE_KEY, seedAsArray, isValidQueue);

        return storedQueue.filter((entry) => this.resources[entry.id] !== undefined);
    }
    // end loadQueue()
    
    
    /**
     * Get the keys of a JSON Object.
     *
     * @param {String} json
     * @return {string[]}
     */
    getKeysOf(json) { return Object.keys(this[json]) }
    
    
    /**
     * Get the entries of a JSON Object.
     *
     * @param {String} json
     * @return {unknown[]}
     */
    getEntriesOf(json) { return Object.values(this[json]) }
    
    
    /**
     * Get an entry in a JSON Object by its ID.
     *
     * @param {String} json
     * @param {String} ID
     * @return {*}
     */
    getEntryAt(json, ID) { return this[json][ID] }
    
    
    /**
     * Get a value by its key from a record in a JSON Object.
     *
     * @param {String} json
     * @param {String} ID
     * @param {String} key
     * @return {*}
     */
    /* getValueAt(json, ID, key) { return this.getEntryAt(json, ID)[key] } */
    getValueAt(json, ID, key)
    {
        return this.getEntryAt(json, ID)[key];
    }
    // end getValueInEntryByKey()
    
    
    /**
     * Set a value for an entry in a JSON object by reference to entry ID and key name.
     *
     * @param {String} json
     * @param {String} ID
     * @param {String} key
     * @param {String} value
     * @return {undefined}
     */
    setValueAt(json, ID, key, value)
    {
        this[json][ID][key] = value;
    }
    // end setValueAt()
    
    
    /**
     * Get a Map from a JSON Object.
     *
     * @param {String} json
     * @return {Map<string, unknown>}
     */
    convertToMap(json) { return new Map(Object.entries(this[json])) }
    // end convertToMap()
    
    
    /**
     * Get a JS Object from a Map.
     *
     * @param {Map} map
     * @return {Object}
     */
    convertToObject(map) { return Object.fromEntries(map.entries()); }
    // end convertToObject()
    
    
    /**
     * Take a subset of a JSON Object by array of IDs.
     *
     * @param {Object} json
     * @param {Array} keys
     * @return {Object}
     */
    collectFrom(json, keys)
    {
        let collection = {};
        for (const key of keys) { collection[key] = json[key]; }
        return collection;
    }
    // end collectFrom()
    
    
    /**
     * Create a custom object from a target JSON Object and a list of desired criteria to pull from it.
     *
     * @param {String} Object The JSON file to use. e.g. 'DataTable'.
     * @param {Array} criteria List of details to pull out. e.g ['name', 'inventory'].
     * @param {Boolean} convertToObject Whether to return a JS Object instead of Map. Default false.
     * @return {Map<any, any>|Object}
     */
    makeSnapshot(Object, criteria, convertToObject = false)
    {
        // create a new Map
        let snapshot = new Map();
        
        // get the JSON Object and it's keys
        const JSON = this[Object];
        const jsonKeys = this.getKeysOf(Object);
        
        // for each key in the JSON Object (e.g. resource ID)
        for (const jsonKey of jsonKeys)
        {
            // make an object to hold the list of criteria we are looking for
            let entryForSnapshot = {};
            
            // for each 'detail' we are looking for
            // make an entry to set into the snapshot
            criteria.forEach(detail => { entryForSnapshot[detail] = JSON[jsonKey][detail]; });
            
            // set the entry into snapshot
            snapshot.set(jsonKey, entryForSnapshot);
        }
        
        // return the snapshot
        return (convertToObject) ? this.convertToObject(snapshot) : snapshot;
        
    }
    // end makeSnapshot()
    
    
}