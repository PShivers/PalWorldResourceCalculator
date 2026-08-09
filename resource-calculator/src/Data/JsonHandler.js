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
import
{
    QUEUE_STORAGE_KEY, INVENTORY_STORAGE_KEY,
    CUSTOM_RESOURCES_STORAGE_KEY, DELETED_RESOURCES_STORAGE_KEY,
    loadFromStorage, saveToStorage
} from "./StorageHandler.js";


// -----------------------------
export default class JsonHandler
{
    constructor()
    {
        this.inventory = inventory;
        this.resources = resources;
        this.applyStoredResourceOverrides();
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
     * Overlay any user-created/edited resources persisted in localStorage onto
     * this.resources, and remove any resources the user has deleted. Must run
     * before applyStoredInventory() so inventory values apply to the final set
     * of resources (including newly-added custom ones).
     *
     * @return {undefined}
     */
    applyStoredResourceOverrides()
    {
        const isValidResourceMap = (parsed) => parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        const customResources = loadFromStorage(CUSTOM_RESOURCES_STORAGE_KEY, {}, isValidResourceMap);
        const deletedResources = loadFromStorage(DELETED_RESOURCES_STORAGE_KEY, [], Array.isArray);

        for (const [ID, entry] of Object.entries(customResources))
        {
            const existingInventory = this.resources[ID]?.inventory ?? 0;
            this.resources[ID] = { ...entry, inventory: existingInventory };
        }

        for (const ID of deletedResources) { delete this.resources[ID]; }
    }
    // end applyStoredResourceOverrides()


    /**
     * Generate the next available resource ID (one past the current highest).
     *
     * @return {String}
     */
    getNextResourceId()
    {
        const ids = Object.keys(this.resources).map(Number).filter((n) => !Number.isNaN(n));
        const maxId = ids.length > 0 ? Math.max(...ids) : 0;
        return String(maxId + 1);
    }
    // end getNextResourceId()


    /**
     * Persist the current in-memory state of a resource (catalog fields only,
     * not its live inventory count, which is tracked separately) to the
     * customResources overlay in localStorage.
     *
     * @param {String} ID
     * @return {undefined}
     */
    persistCustomResource(ID)
    {
        const { name, key, img, group, recipe, usedInRecipesFor } = this.resources[ID];
        const snapshot = { name, key, img, group, usedInRecipesFor };
        if (recipe !== undefined && recipe.length > 0) { snapshot.recipe = recipe; }

        const isValidResourceMap = (parsed) => parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        const customResources = loadFromStorage(CUSTOM_RESOURCES_STORAGE_KEY, {}, isValidResourceMap);
        customResources[ID] = snapshot;
        saveToStorage(CUSTOM_RESOURCES_STORAGE_KEY, customResources);
    }
    // end persistCustomResource()


    /**
     * Add or update a back-link on an ingredient's usedInRecipesFor, recording
     * that resource `userID` uses it in a recipe at quantity `qty`.
     *
     * @param {String} ingredientID
     * @param {String} userID
     * @param {Number} qty
     * @return {undefined}
     */
    addBackLink(ingredientID, userID, qty)
    {
        const ingredient = this.resources[ingredientID];
        if (ingredient === undefined) { return; }

        const existingIndex = ingredient.usedInRecipesFor.findIndex((entry) => String(entry.id) === String(userID));
        if (existingIndex === -1) { ingredient.usedInRecipesFor.push({ id: String(userID), qty }); }
        else { ingredient.usedInRecipesFor[existingIndex].qty = qty; }

        this.persistCustomResource(ingredientID);
    }
    // end addBackLink()


    /**
     * Remove a back-link from an ingredient's usedInRecipesFor.
     *
     * @param {String} ingredientID
     * @param {String} userID
     * @return {undefined}
     */
    removeBackLink(ingredientID, userID)
    {
        const ingredient = this.resources[ingredientID];
        if (ingredient === undefined) { return; }

        ingredient.usedInRecipesFor = ingredient.usedInRecipesFor.filter((entry) => String(entry.id) !== String(userID));
        this.persistCustomResource(ingredientID);
    }
    // end removeBackLink()


    /**
     * Create a new resource with an auto-assigned ID, wiring up back-links on
     * any ingredients used in its recipe.
     *
     * @param {Object} fields {name, img, group, recipe: [{id, qty}]|undefined}
     * @return {String} The new resource's ID.
     */
    createResource({ name, img, group, recipe })
    {
        const ID = this.getNextResourceId();

        this.resources[ID] =
        {
            name,
            key: name,
            img,
            group,
            inventory: 0,
            usedInRecipesFor: []
        };

        if (recipe && recipe.length > 0) { this.resources[ID].recipe = recipe; }

        for (const ingredient of (recipe ?? [])) { this.addBackLink(ingredient.id, ID, ingredient.qty); }

        this.persistCustomResource(ID);

        return ID;
    }
    // end createResource()


    /**
     * Update an existing resource's catalog fields and recipe, diffing the old
     * and new recipe to keep ingredient back-links in sync.
     *
     * @param {String} ID
     * @param {Object} fields {name, img, group, recipe: [{id, qty}]|undefined}
     * @return {undefined}
     */
    updateResource(ID, { name, img, group, recipe })
    {
        const resource = this.resources[ID];
        if (resource === undefined) { return; }

        const oldRecipe = resource.recipe ?? [];
        const newRecipe = recipe ?? [];

        const oldByIngredientId = new Map(oldRecipe.map((entry) => [String(entry.id), entry.qty]));
        const newByIngredientId = new Map(newRecipe.map((entry) => [String(entry.id), entry.qty]));

        // ingredients removed entirely
        for (const ingredientId of oldByIngredientId.keys())
        {
            if (!newByIngredientId.has(ingredientId)) { this.removeBackLink(ingredientId, ID); }
        }

        // ingredients added, or with a changed quantity
        for (const [ingredientId, newQty] of newByIngredientId)
        {
            if (oldByIngredientId.get(ingredientId) !== newQty) { this.addBackLink(ingredientId, ID, newQty); }
        }

        resource.name = name;
        resource.key = name;
        resource.img = img;
        resource.group = group;

        if (newRecipe.length > 0) { resource.recipe = newRecipe; }
        else { delete resource.recipe; }

        this.persistCustomResource(ID);
    }
    // end updateResource()


    /**
     * Delete a resource. If other resources use it as an ingredient, the
     * deletion is blocked (returning their names) unless `force` is passed,
     * in which case it's also stripped out of their recipes. Always cleans up
     * this resource's own back-links on its ingredients.
     *
     * @param {String} ID
     * @param {Object} [options] {force: Boolean}
     * @return {Object} {blocked: Boolean, usedByNames: [String]|undefined}
     */
    deleteResource(ID, { force = false } = {})
    {
        const resource = this.resources[ID];
        if (resource === undefined) { return { blocked: false }; }

        const usedBy = resource.usedInRecipesFor ?? [];

        if (usedBy.length > 0 && !force)
        {
            const usedByNames = usedBy.map((entry) => this.resources[entry.id]?.name ?? `#${entry.id}`);
            return { blocked: true, usedByNames };
        }

        // cascade: strip this item out of any other recipe that referenced it
        for (const entry of usedBy)
        {
            const other = this.resources[entry.id];
            if (other === undefined) { continue; }
            other.recipe = (other.recipe ?? []).filter((ingredient) => String(ingredient.id) !== String(ID));
            if (other.recipe.length === 0) { delete other.recipe; }
            this.persistCustomResource(entry.id);
        }

        // clean up this resource's own back-links on its ingredients
        for (const ingredient of (resource.recipe ?? [])) { this.removeBackLink(ingredient.id, ID); }

        delete this.resources[ID];

        const isValidResourceMap = (parsed) => parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        const customResources = loadFromStorage(CUSTOM_RESOURCES_STORAGE_KEY, {}, isValidResourceMap);
        delete customResources[ID];
        saveToStorage(CUSTOM_RESOURCES_STORAGE_KEY, customResources);

        const deletedResources = loadFromStorage(DELETED_RESOURCES_STORAGE_KEY, [], Array.isArray);
        if (!deletedResources.includes(ID)) { deletedResources.push(ID); }
        saveToStorage(DELETED_RESOURCES_STORAGE_KEY, deletedResources);

        return { blocked: false };
    }
    // end deleteResource()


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