// public/js/utils/ActionRenderer.js
class ActionRenderer {
    /**
     * @param {Object} actionHelper - Instanz mit getAvailableActions, getPrimaryAction
     * @param {Object} statusActionMatrix - Matrix JSON
     * @param {Object} opts
     *   - onExecute(action, job, $btn) optional callback to actually execute action (server call).
     *   - i18n(fn) optional function to translate labels/tooltips: fn(str) => translated
     */
    constructor(actionHelper, statusActionMatrix, notificationManager, opts = {}) {
        this.actionHelper = actionHelper;
        this.statusActionMatrix = statusActionMatrix;
        this.notificationManager = notificationManager;
        this.onExecute = opts.onExecute || null;
        this.i18n = typeof opts.i18n === 'function' ? opts.i18n : (s => s);
        // CSS classes used: btn-action, btn-primary, btn-disabled, btn-spinner
        // Event delegation root for action clicks to avoid multiple handlers:
        this._delegationRoot = opts.delegationRoot || document;
        this._bindDelegation(); // 👈 DIESE METHODE MUSS EXISTIEREN
    }

    /**
     * Bind delegated click handler. Single delegation root to avoid many listeners.
     */
    _bindDelegation() {
        const self = this;
        $(this._delegationRoot).off('click.uscs.action', '.btn-action').on('click.uscs.action', '.btn-action', function (ev) {
            const $btn = $(this);
            const desc = $btn.data('action-desc');
            const job = $btn.data('job-obj');
            // ignore clicks on disabled buttons
            if (!desc || !job) return;
            if (!desc.enabled) {
                // optionally show reason toast
                const reason = desc.reason || $btn.data('tooltip') || 'Aktion nicht verfügbar';
                self._showToast(reason);
                return;
            }
            // handle confirm
            if (desc.confirm) {
                const ok = window.confirm(self.i18n(`Bist du sicher, dass du "${desc.label}" ausführen möchtest?`));
                if (!ok) return;
            }
            // show spinner + disable
            self._setButtonLoading($btn, true);

            // If custom onExecute provided, call it and wait
            if (typeof self.onExecute === 'function') {
                try {
                    const res = self.onExecute(desc, job, $btn);
                    if (res && typeof res.then === 'function') {
                        res.then(() => {
                            self._setButtonLoading($btn, false);
                        }).catch(err => {
                            self._setButtonLoading($btn, false);
                            self._handleActionError(err, desc, job, $btn);
                        });
                    } else {
                        // sync
                        self._setButtonLoading($btn, false);
                    }
                } catch (err) {
                    self._setButtonLoading($btn, false);
                    self._handleActionError(err, desc, job, $btn);
                }
            } else {
                // default: trigger a jQuery event that callers can listen to
                $btn.trigger('uscs:action', [desc, job]);
                self._setButtonLoading($btn, false);
            }
        });
    }

    /**
     * Render actions for a single job into a jQuery container.
     * @param {Object} job
     * @param {Object} systemState
     * @param {jQuery|HTMLElement|string} container
     */
    renderJobActions(job, systemState, container) {
        const $container = (container instanceof jQuery) ? container : $(container);
        if ($container.length === 0) return;

        const actions = this.actionHelper.getAvailableActions(job, this.statusActionMatrix, systemState);
        const primaryAction = this.actionHelper.getPrimaryAction(job, this.statusActionMatrix, systemState);

        $container.empty();
        actions.forEach(action => {
            const $btn = this._createActionButton(action, job, primaryAction);
            $container.append($btn);
        });
    }

    /**
     * Create a jQuery button element for the action.
     * Adds data attributes for delegation: data-action, data-job
     */
    _createActionButton(action, job, primaryAction) {
        const isPrimary = primaryAction && primaryAction.id === action.id;
        const cls = `btn-action btn-${this._escapeCssName(action.type || action.id)} ${isPrimary ? 'btn-primary' : ''}`;
        const safeLabel = this._escapeHtml(action.label || action.type || action.id);
        const icon = (action.icon || '');
        const title = action.enabled ? (action.tooltip ? this.i18n(action.tooltip) : this.i18n(action.label)) : this.i18n(action.reason || action.tooltip || 'Nicht verfügbar');

        // Build button element
        const $btn = $(`<button type="button" class="${cls}" aria-pressed="${isPrimary ? 'true' : 'false'}"></button>`);
        $btn.attr('data-action', action.id);
        $btn.attr('data-job', job.id);
        $btn.attr('title', title);
        $btn.attr('aria-label', title);
        $btn.attr('aria-disabled', (!action.enabled).toString());
        // add tooltip data for libs or fallback
        $btn.data('tooltip', title);

        // content: icon + label (hide label if disabled show spinner symbol)
        const inner = $('<span class="btn-content"></span>');
        inner.append($('<span class="btn-icon"></span>').text(icon));
        inner.append($('<span class="btn-label"></span>').text(action.enabled ? safeLabel : this.i18n('Warten')));
        $btn.append(inner);

        if (!action.enabled) {
            $btn.addClass('btn-disabled').prop('disabled', true);
        }

        // attach metadata for handler: server path etc
        $btn.data('action-desc', action);
        $btn.data('job-obj', job);

        return $btn;
    }

    /**
     * Replace :id / :path placeholders in server.path if present.
     * @param {string} template
     * @param {Object} job
     */
    buildServerPath(template, job) {
        if (!template || !job) return template;
        return template.replace(/:id/g, encodeURIComponent(job.id || ''))
                       .replace(/:path/g, encodeURIComponent(job.targetPath || job.path || ''));
    }

    /**
     * Show or hide a small spinner state on button
     */
    _setButtonLoading($btn, loading) {
        if (loading) {
            $btn.addClass('btn-spinner').prop('disabled', true);
            // optionally swap label
            $btn.find('.btn-label').data('orig', $btn.find('.btn-label').text()).text(this.i18n('Bitte warten…'));
        } else {
            $btn.removeClass('btn-spinner').prop('disabled', !$btn.data('action-desc').enabled);
            const orig = $btn.find('.btn-label').data('orig');
            if (orig) $btn.find('.btn-label').text(orig);
        }
    }

    _handleActionError(err, actionDesc, job, $btn) {
        console.error('Action execution failed', err);
        const msg = (err && err.message) ? err.message : 'Fehler';
        this._showToast(this.i18n('Aktion fehlgeschlagen: ') + ' ' + msg);
        // keep button enabled state according to actionDesc.enabled
        $btn.prop('disabled', !$btn.data('action-desc').enabled);
    }

    _showToast(msg) {
        // Use our NotificationManager
        if (this.notificationManager) {
            this.notificationManager.showInfo(msg);
            return;
        }
        // fallback
        console.warn('[Toast]', msg);
    }

    /**
     * Utility: escape html (very small)
     */
    _escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
    }

    _escapeCssName(name) {
        return String(name || '').replace(/[^a-z0-9_\-]/gi, '-').toLowerCase();
    }

    /**
     * Batch helper: render actions suitable for multiple selected jobs.
     * Renders to a container the available batch actions with enabled state.
     */
    renderBatchActions(jobs, systemState, container) {
        const $container = (container instanceof jQuery) ? container : $(container);
        $container.empty();
        const batchActions = this.actionHelper.getBatchAvailableActions(jobs, this.statusActionMatrix, systemState);
        batchActions.forEach(b => {
            const fakeAction = {
                id: b.id,
                type: b.type,
                label: b.label,
                icon: '', tooltip: b.reason || b.label,
                enabled: b.enabled,
                confirm: false
            };
            const $btn = this._createActionButton(fakeAction, { id: 'BATCH', targetPath: '' }, null);
            $btn.attr('data-batch', true).data('batch-info', { count: b.applicableCount });
            $container.append($btn);
        });
    }
}

// Browser Export
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ActionRenderer;
} else {
    window.ActionRenderer = ActionRenderer;
}