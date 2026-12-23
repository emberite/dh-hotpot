/**
 * How cooking fits into the system's rests, picked with the world setting `restCooking`:
 * - off:              rests work as the system has them.
 * - short/long/both:  "Make a Feast" is offered as a downtime move in the rest dialog;
 *                     taking downtime with it selected opens the kitchen.
 * - replace:          Beast Feast style, the party makes a feast instead of resting:
 *                     the short and long rest buttons are hidden on character and party sheets.
 * The move is added to each rest dialog as it opens, never to the system's Homebrew setting.
 */
import { MODULE_ID } from './flavors.mjs';

export const REST_COOKING = ['off', 'short', 'long', 'both', 'replace'];
export const COOK_MOVE = 'dhHotpotFeast';
const COOK_IMG = 'icons/tools/cooking/pot-camping-iron-black.webp';

const CATEGORIES = { short: ['shortRest'], long: ['longRest'], both: ['shortRest', 'longRest'] };

export function restCooking() {
    return game.settings.get(MODULE_ID, 'restCooking');
}

/** Hide the rest buttons only when the feast replaces rests. */
export function applyRestMode(mode = restCooking()) {
    document.body.classList.toggle('dh-hotpot-no-rest', mode === 'replace');
}

function cookMove() {
    return {
        id: COOK_MOVE,
        name: game.i18n.localize('DHHOTPOT.Downtime.Name'),
        icon: 'fa-solid fa-fire-burner',
        img: COOK_IMG,
        description: `<p>${game.i18n.localize('DHHOTPOT.Downtime.Description')}</p>`,
        actions: [],
        effects: []
    };
}

/** Times the cooking move is selected in the dialog right now, across both rest categories. */
function cookSelected(app) {
    return Object.values(app.moveData ?? {}).reduce((n, cat) => n + (cat?.moves?.[COOK_MOVE]?.selected ?? 0), 0);
}

/**
 * @param {() => unknown} openKitchen  opens the kitchen (passed in to keep this file free of the kitchen import)
 */
export function registerDowntime(openKitchen) {
    const Downtime = game.system.api?.applications?.dialogs?.Downtime;
    if (!Downtime) {
        console.warn(`${MODULE_ID} | the system's downtime dialog was not found: no cooking downtime move`);
        return;
    }

    // Add the move to this dialog's own copy of the rest moves, before its first render.
    const prepareContext = Downtime.prototype._prepareContext;
    Downtime.prototype._prepareContext = async function (options) {
        if (!this._dhHotpotMove) {
            this._dhHotpotMove = true;
            for (const cat of CATEGORIES[restCooking()] ?? []) {
                const moves = this.moveData?.[cat]?.moves;
                if (moves && !moves[COOK_MOVE]) moves[COOK_MOVE] = cookMove();
            }
        }
        return prepareContext.call(this, options);
    };

    // Taking downtime with the move selected opens the kitchen (after the system posts its chat card).
    const actions = Downtime.DEFAULT_OPTIONS.actions;
    const takeDowntime = actions.takeDowntime;
    actions.takeDowntime = async function (event, target) {
        const cooking = cookSelected(this) > 0;
        const result = await takeDowntime.call(this, event, target);
        if (cooking) openKitchen();
        return result;
    };

    // The system's rest move tooltip reads the Homebrew setting, where this move is not: give it its own.
    Hooks.on('renderDhpDowntime', async (app, html) => {
        const root = html instanceof HTMLElement ? html : html[0];
        const links = root?.querySelectorAll(`.activity-container[data-move="${COOK_MOVE}"]`);
        if (!links?.length) return;
        const move = cookMove();
        const tooltip = await foundry.applications.handlebars.renderTemplate(
            'systems/daggerheart/templates/ui/tooltip/basic.hbs',
            { name: move.name, img: move.img, description: move.description }
        );
        for (const link of links) {
            delete link.dataset.tooltip;
            link.dataset.tooltipHtml = tooltip;
            link.classList.add('dh-hotpot-move');
        }
    });
}

/**
 * Worlds from before `restCooking` had a Boolean `hideRestButtons` (default on). A world that saved it
 * as on keeps rests replaced by the feast; anything else starts on the new default (rests unchanged).
 * The old setting is deleted once read.
 */
export async function migrateRestSetting() {
    if (!game.user.isActiveGM) return;
    const storage = game.settings.storage.get('world');
    const old = storage?.getSetting(`${MODULE_ID}.hideRestButtons`);
    if (!old) return;
    let value = old.value;
    if (typeof value === 'string') {
        try { value = JSON.parse(value); } catch { /* keep the raw value */ }
    }
    const current = storage.getSetting(`${MODULE_ID}.restCooking`);
    if (!current && value === true) await game.settings.set(MODULE_ID, 'restCooking', 'replace');
    await old.delete();
    console.log(`${MODULE_ID} | migrated hideRestButtons=${value} to restCooking=${restCooking()}`);
}
