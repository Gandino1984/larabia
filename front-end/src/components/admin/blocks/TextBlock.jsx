// magazine-front/src/components/admin/blocks/TextBlock.jsx
//
// `lang` (utils/contentLang.js): `mainLang` edits the original; another one, that
// language's version (translations_block), with the original shown above.
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { safeHtml } from '../../../utils/safeHtml';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import BlockTools from './BlockTools';
import { LANG_NAMES, hasText, parseTranslations, withTranslation } from '../../../utils/contentLang';
import './BlockStyles.css';
import './TextBlock.css';

// Custom toolbar with formatting options
const modules = {
    toolbar: [
        // Text formatting
        [{ 'header': [1, 2, 3, false] }],
        ['bold', 'italic', 'underline'],

        // Text color
        [{ 'color': [] }],

        // Text alignment
        [{ 'align': [] }],

        // Lists
        [{ 'list': 'ordered'}, { 'list': 'bullet' }],

        // Clear formatting
        ['clean']
    ]
};

const formats = [
    'header',
    'bold', 'italic', 'underline',
    'color',
    'align',
    'list', 'bullet',
];

function TextBlock({ block, onUpdate, onDelete, onMove, first, last, lang = 'es', mainLang = 'es' }) {
    const { t } = useTranslation();
    const quillRef = useRef(null);
    const translating = lang !== mainLang;
    const value = translating
        ? parseTranslations(block.translations_block)[lang]?.content || ''
        : block.content || '';

    // `source`: 'user' when someone writes; 'api' when Quill rewrites the
    // HTML its own way on opening it (not an edit: it isn't saved for that).
    const handleChange = (content, _delta, source) => {
        // Quill reports its empty paragraph when a version is first opened:
        // that isn't an edit.
        if (!hasText(content) && !hasText(value)) return;
        const asOpened = source === 'api' ? { was: block } : undefined;
        if (translating) {
            onUpdate({ ...block, translations_block: withTranslation(block.translations_block, lang, 'content', content) }, asOpened);
        } else {
            onUpdate({ ...block, content: content }, asOpened);
        }
    };

    return (
        <div className="content-block text-block">
            <BlockTools
                label={`${t('editor.blocks.textLabel', 'Texto')}${translating ? ` · ${LANG_NAMES[lang]}` : ''}`}
                first={first}
                last={last}
                onMove={onMove}
                onDelete={() => onDelete(block)}
            />
            <div
                className="block-content"
                style={{
                    '--ql-heading': `"${t('cine.heading', 'Título')}"`,
                    '--ql-normal': `"${t('cine.normalText', 'Normal')}"`
                }}
            >
                {translating && hasText(block.content) && (
                    <details className="block-original">
                        <summary>{t('contentLang.showOriginal', 'Ver el original')}</summary>
                        <div className="block-original__text" lang={mainLang} dangerouslySetInnerHTML={{ __html: safeHtml(block.content) }} />
                    </details>
                )}
                <ReactQuill
                    key={lang}
                    ref={quillRef}
                    theme="snow"
                    value={value}
                    onChange={handleChange}
                    modules={modules}
                    formats={formats}
                    placeholder={translating
                        ? t('contentLang.textPlaceholder', { lang: LANG_NAMES[lang], defaultValue: 'Escribe aquí la versión en {{lang}} de este párrafo…' })
                        : t('editor.blocks.textPlaceholder', 'Escribe aquí el contenido del párrafo...')}
                    className="text-block-editor"
                />
            </div>
        </div>
    );
}

export default TextBlock;
