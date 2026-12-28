// magazine-front/src/components/admin/blocks/IframeBlock.jsx
import { useTranslation } from 'react-i18next';
import BlockTools from './BlockTools';
import { safeUrl } from '../../../utils/safeHtml';
import './BlockStyles.css';

function IframeBlock({ block, onUpdate, onDelete, onMove, first, last }) {
    const { t } = useTranslation();
    const handleChange = (field, value) => {
        onUpdate({
            ...block,
            [field]: value
        });
    };

    return (
        <div className="content-block iframe-block">
            <BlockTools
                label={t('cine.blockVideo', 'Vídeo')}
                first={first}
                last={last}
                onMove={onMove}
                onDelete={() => onDelete(block)}
            />
            <div className="block-content">
                <input
                    type="url"
                    aria-label={t('editor.blocks.iframeUrl', 'URL del contenido a insertar (YouTube, Vimeo, Google Maps, etc.)')}
                    placeholder={t('editor.blocks.iframeUrl', 'URL del contenido a insertar (YouTube, Vimeo, Google Maps, etc.)')}
                    value={block.iframe_url || ''}
                    onChange={(e) => handleChange('iframe_url', e.target.value)}
                    className="iframe-url-input"
                />
                <div className="iframe-dimensions">
                    <input
                        type="text"
                        aria-label={t('editor.blocks.width', 'Ancho')}
                        placeholder={t('editor.blocks.width', 'Ancho')}
                        value={block.iframe_width || '100%'}
                        onChange={(e) => handleChange('iframe_width', e.target.value)}
                        className="dimension-input"
                    />
                    <input
                        type="text"
                        aria-label={t('editor.blocks.height', 'Alto')}
                        placeholder={t('editor.blocks.height', 'Alto')}
                        value={block.iframe_height || '400px'}
                        onChange={(e) => handleChange('iframe_height', e.target.value)}
                        className="dimension-input"
                    />
                </div>
                {safeUrl(block.iframe_url) && (
                    <div className="iframe-preview">
                        <iframe
                            src={safeUrl(block.iframe_url)}
                            width={block.iframe_width || '100%'}
                            height={block.iframe_height || '400px'}
                            frameBorder="0"
                            allowFullScreen
                            title={t('article.detail.embedTitle', 'Contenido embebido')}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}

export default IframeBlock;
