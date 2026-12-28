// magazine-front/src/components/admin/blocks/BlockTools.jsx
//
// What can be done with a block of the story: move it up or down, delete it.
// In view only on the block being touched (BlockStyles.css).
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';

function BlockTools({ label, first, last, onMove, onDelete }) {
    const { t } = useTranslation();
    const ref = useRef(null);
    // Moving the block takes the focus off the button: give it back, so it can
    // be pressed again.
    const move = (by) => {
        onMove(by);
        requestAnimationFrame(() => ref.current?.querySelector(by < 0 ? '.is-up' : '.is-down')?.focus({ preventScroll: true }));
    };
    const up = t('cine.moveUp', 'Subir');
    const down = t('cine.moveDown', 'Bajar');
    const remove = t('editor.blocks.delete', 'Eliminar bloque');
    return (
        <div className="block-tools" ref={ref}>
            <span className="block-tools__label">{label}</span>
            {/* Nowhere to move an only block. */}
            {!(first && last) && (
                <>
                    <button type="button" className="block-tools__btn is-up" onClick={() => move(-1)} disabled={first} title={up} aria-label={up}>
                        <ArrowUp size={18} aria-hidden="true" />
                    </button>
                    <button type="button" className="block-tools__btn is-down" onClick={() => move(1)} disabled={last} title={down} aria-label={down}>
                        <ArrowDown size={18} aria-hidden="true" />
                    </button>
                </>
            )}
            <button type="button" className="block-tools__btn" onClick={onDelete} title={remove} aria-label={remove}>
                <Trash2 size={17} aria-hidden="true" />
            </button>
        </div>
    );
}

export default BlockTools;
