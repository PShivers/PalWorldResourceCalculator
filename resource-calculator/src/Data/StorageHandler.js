export const QUEUE_STORAGE_KEY = 'palcalc:queue:v1';
export const INVENTORY_STORAGE_KEY = 'palcalc:inventory:v1';
export const CUSTOM_RESOURCES_STORAGE_KEY = 'palcalc:customResources:v1';
export const DELETED_RESOURCES_STORAGE_KEY = 'palcalc:deletedResources:v1';


/**
 * Load and parse JSON from localStorage, falling back safely on any failure.
 *
 * @param {String} key The localStorage key to read.
 * @param {*} fallback Value to return if storage is empty, unavailable, corrupt, or invalid.
 * @param {Function} [validate] Optional predicate the parsed value must satisfy to be accepted.
 * @return {*}
 */
export function loadFromStorage(key, fallback, validate = () => true)
{
    try
    {
        const raw = localStorage.getItem(key);
        if (raw === null) { return fallback; }

        const parsed = JSON.parse(raw);
        return validate(parsed) ? parsed : fallback;
    }
    catch (err)
    {
        console.warn(`StorageHandler: failed to load '${key}' from localStorage, using fallback.`, err);
        return fallback;
    }
}
// end loadFromStorage()


/**
 * Serialize and write a value to localStorage, failing safely on any error
 * (quota exceeded, storage disabled/unavailable in private browsing, etc).
 *
 * @param {String} key The localStorage key to write.
 * @param {*} data The value to serialize and store.
 * @return {Boolean} Whether the write succeeded.
 */
export function saveToStorage(key, data)
{
    try
    {
        localStorage.setItem(key, JSON.stringify(data));
        return true;
    }
    catch (err)
    {
        console.warn(`StorageHandler: failed to save '${key}' to localStorage.`, err);
        return false;
    }
}
// end saveToStorage()