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
export const COOK_MOVE = 'dhPotluckFeast';
const COOK_IMG = 'icons/tools/cooking/pot-camping-iron-black.webp';

const CATEGORIES = { short: ['shortRest'], long: ['longRest'], both: ['shortRest', 'longRest'] };

export function restCooking() {
    return game.settings.get(MODULE_ID, 'restCooking');
}

/** Hide the rest buttons only when the feast replaces rests. */
export function applyRestMode(mode = restCooking()) {
    document.body.classList.toggle('dh-potluck-no-rest', mode === 'replace');
}

function cookMove() {
    return {
        id: COOK_MOVE,
        name: game.i18n.localize('DHPOTLUCK.Downtime.Name'),
        icon: 'fa-solid fa-fire-burner',
        img: COOK_IMG,
        description: `<p>${game.i18n.localize('DHPOTLUCK.Downtime.Description')}</p>`,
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
        if (!this._dhPotluckMove) {
            this._dhPotluckMove = true;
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
            link.classList.add('dh-potluck-move');
        }
    });
}
