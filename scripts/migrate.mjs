/**
 * Before 0.8.0 this module was "Hotpot" (id `dh-hotpot`). Foundry treats the new id as a different module,
 * so everything a world saved under the old id is copied over once. The old settings and flags are left
 * alone, and the old larder compendium keeps its name (see larder.mjs) so links to its items still work.
 */
import { MODULE_ID } from './flavors.mjs';

export const LEGACY_ID = 'dh-hotpot';
const DONE = 'migratedFromHotpot';
const CLIENT_KEYS = ['diceSoNice', 'theme'];
const WORLD_KEYS = ['beastFeastGear', 'restCooking', 'larderStorage'];

/** A stored setting value: Foundry keeps them as JSON strings. */
function parse(value) {
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return value; }
}

export function registerMigration() {
    game.settings.register(MODULE_ID, DONE, { scope: 'world', config: false, type: Boolean, default: false });

    // Client options live in the browser: carry them over unless this browser already has a new value.
    const client = game.settings.storage.get('client');
    for (const key of CLIENT_KEYS) {
        const old = client?.getItem(`${LEGACY_ID}.${key}`);
        if (old != null && client.getItem(`${MODULE_ID}.${key}`) == null) client.setItem(`${MODULE_ID}.${key}`, old);
    }
}

/** Copy the old module's flags on each document into the new scope, where the new scope has none. */
function flagUpdates(docs) {
    return docs
        .filter(d => d._source.flags?.[LEGACY_ID] && !d._source.flags[MODULE_ID])
        .map(d => ({ _id: d.id, [`flags.${MODULE_ID}`]: foundry.utils.deepClone(d._source.flags[LEGACY_ID]) }));
}

/** World data: cookbooks, options and document flags. Runs once, on the active GM's client. */
export async function migrateFromHotpot() {
    if (!game.user.isActiveGM || game.settings.get(MODULE_ID, DONE)) return;
    const storage = game.settings.storage.get('world');
    const stored = key => storage.getSetting(key);

    const books = stored(`${LEGACY_ID}.cookbooks`);
    if (books) {
        const current = game.settings.get(MODULE_ID, 'cookbooks') ?? {};
        await game.settings.set(MODULE_ID, 'cookbooks', { ...parse(books.value), ...current });
    }
    for (const key of WORLD_KEYS) {
        const old = stored(`${LEGACY_ID}.${key}`);
        if (old && !stored(`${MODULE_ID}.${key}`)) await game.settings.set(MODULE_ID, key, parse(old.value));
    }
    // Before 0.6.0 restCooking was a Boolean, hideRestButtons.
    const hideRest = stored(`${LEGACY_ID}.hideRestButtons`);
    if (hideRest && parse(hideRest.value) === true && !stored(`${MODULE_ID}.restCooking`)) {
        await game.settings.set(MODULE_ID, 'restCooking', 'replace');
    }

    await Actor.updateDocuments(flagUpdates(game.actors.contents));
    await Item.updateDocuments(flagUpdates(game.items.contents));
    await Folder.updateDocuments(flagUpdates(game.folders.contents));
    // Meal cards store their HTML, so its class names need the new prefix to keep their styling.
    const messages = game.messages.contents;
    const updates = flagUpdates(messages).map(u => ({
        ...u,
        content: game.messages.get(u._id)._source.content.replaceAll(LEGACY_ID, MODULE_ID)
    }));
    await ChatMessage.updateDocuments(updates);

    await game.settings.set(MODULE_ID, DONE, true);
    console.log(`${MODULE_ID} | checked for data from ${LEGACY_ID} and copied what was there`);
}
