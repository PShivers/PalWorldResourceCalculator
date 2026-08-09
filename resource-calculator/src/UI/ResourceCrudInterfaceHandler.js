import InterfaceHandler from "./InterfaceHandler.js";

export default class ResourceCrudInterfaceHandler extends InterfaceHandler
{
    /**
     * Handles create/update/delete of resources (items and their recipes)
     * from the "Manage Items" UI, delegating the actual data mutation and
     * persistence to JsonHandler.
     *
     * @return {undefined}
     */
    constructor()
    {
        super();
    }


    /**
     * Read an uploaded image File as a data: URI.
     *
     * @param {File} file
     * @return {Promise<String>}
     */
    readImageFileAsDataURI(file)
    {
        return new Promise((resolve, reject) =>
        {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
    }
    // end readImageFileAsDataURI()


    /**
     * Build the initial form state for editing an existing resource.
     *
     * @param {String} ID
     * @return {Object}
     */
    getResourceForEdit(ID)
    {
        const resource = this.getResourceAt(ID);
        return {
            id: ID,
            name: resource.name,
            group: resource.group,
            img: resource.img,
            imgPreviewSrc: this.getResourceImageSrc(resource.img),
            ingredients: (resource.recipe ?? []).map((entry) => ({ id: String(entry.id), qty: entry.qty }))
        };
    }
    // end getResourceForEdit()


    /**
     * Validate and save a resource form. Creates a new resource if `id` is
     * falsy, otherwise updates the existing one at `id`.
     *
     * @param {Object} form {id, name, img, group, ingredients: [{id, qty}]}
     * @return {Object} {ok: Boolean, error: String|undefined, id: String|undefined}
     */
    saveResource({ id, name, img, group, ingredients })
    {
        const trimmedName = (name ?? '').trim();
        if (trimmedName === '') { return { ok: false, error: 'Name is required.' }; }
        if (!img) { return { ok: false, error: 'An image is required.' }; }

        const recipe = (ingredients ?? [])
            .filter((row) => row.id !== '' && row.id !== null && Number(row.qty) > 0)
            .map((row) => ({ id: String(row.id), qty: Number(row.qty) }));

        if (id && recipe.some((entry) => String(entry.id) === String(id)))
        {
            return { ok: false, error: 'An item cannot use itself as an ingredient.' };
        }

        if (id) { this.JSON.updateResource(id, { name: trimmedName, img, group, recipe }); }
        else { id = this.JSON.createResource({ name: trimmedName, img, group, recipe }); }

        this.dispatchResourcesChanged();

        return { ok: true, id };
    }
    // end saveResource()


    /**
     * Attempt to delete a resource. If it's used as an ingredient elsewhere
     * and `force` is false, the deletion is refused and the blocking
     * references are returned so the UI can confirm before retrying with
     * `force: true`.
     *
     * @param {String} ID
     * @param {Boolean} [force]
     * @return {Object} {blocked: Boolean, usedByNames: [String]|undefined}
     */
    deleteResource(ID, force = false)
    {
        const result = this.JSON.deleteResource(ID, { force });
        if (!result.blocked) { this.dispatchResourcesChanged(); }
        return result;
    }
    // end deleteResource()


    /**
     * Tell Alpine components bound to the resources JSON to re-fetch it,
     * since resource creation/deletion changes the object's keys (which
     * Alpine's reactivity does not pick up from in-place mutation alone).
     *
     * @return {undefined}
     */
    dispatchResourcesChanged()
    {
        // event name must stay lowercase: HTML lowercases attribute names,
        // so an @EventName.window="" listener can only ever match a
        // lowercase CustomEvent name dispatched from JS.
        window.dispatchEvent(new CustomEvent('palcalc-resources-changed'));
    }
    // end dispatchResourcesChanged()


    /**
     * Serialize the full current resources catalog back into resources.js
     * source text and trigger a file-save dialog, so in-app additions/edits
     * can be committed back into the repo as the new canonical data.
     *
     * @return {Promise<void>}
     */
    async saveJSON_resources()
    {
        const fileContent = `export default ${JSON.stringify(this.JSON.resources, null, 4)}\n`;
        await this.saveToLocal(fileContent, 'resources.js');
    }
    // end saveJSON_resources()
}
