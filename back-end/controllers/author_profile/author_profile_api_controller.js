// back-end/controllers/author_profile/author_profile_api_controller.js
import authorProfileController from "./author_profile_controller.js";
import author_profile_model from "../../models/author_profile_model.js";
import { requireOwnerOrSuperAdmin, requireSuperAdmin, roleSnapshot, positiveId } from "../../utils/authHelper.js";
import { syncUserPhoto } from "../../utils/userPhoto.js";
import { cleanSocialFields } from "../../utils/socialLinks.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Where the author photos live (MagazineUploadMiddleware writes them there).
const AUTHOR_PROFILES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "uploads", "author-profiles");

// A profile is created / changed only by its person or a super admin (sends the 403).
const MINE_ONLY = 'Solo puedes editar tu propio perfil';
const ownUserOnly = (req, res, userId) =>
    requireOwnerOrSuperAdmin(req, res, (user) => Number(user.id_user) === Number(userId), MINE_ONLY);
const ownProfileOnly = (req, res, profileId) => requireOwnerOrSuperAdmin(req, res, async (user) => {
    const profile = await author_profile_model.findByPk(profileId, { attributes: ['user_id'] });
    return !!profile && Number(profile.user_id) === Number(user.id_user);
}, MINE_ONLY);

// Every profile, drafts and hidden ones too: super admins only.
async function getAll(req, res) {
    try {
        if (!(await requireSuperAdmin(req, res))) return;
        const { error, data, message } = await authorProfileController.getAll();
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - getAll() - Error =", err);
        res.status(500).json({
            error: "Error al obtener todos los perfiles",
            details: err.message
        });
    }
}

async function getAllPublished(req, res) {
    try {
        const { error, data, message } = await authorProfileController.getAllPublished();
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - getAllPublished() - Error =", err);
        res.status(500).json({
            error: "Error al obtener los perfiles de autores",
            details: err.message
        });
    }
}

async function getFeatured(req, res) {
    try {
        const { error, data, message } = await authorProfileController.getFeatured();
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - getFeatured() - Error =", err);
        res.status(500).json({
            error: "Error al obtener perfiles destacados",
            details: err.message
        });
    }
}

async function getById(req, res) {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({
                error: 'El ID del perfil es obligatorio'
            });
        }

        const { error, data } = await authorProfileController.getById(id);

        if (error) {
            return res.status(404).json({ error });
        }

        res.json({ error, data });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - getById() - Error =", err);
        res.status(500).json({
            error: "Error al obtener el perfil",
            details: err.message
        });
    }
}

async function getByUserId(req, res) {
    try {
        const { userId } = req.params;

        if (!userId) {
            return res.status(400).json({
                error: 'El ID del usuario es obligatorio'
            });
        }

        const { error, data, message } = await authorProfileController.getByUserId(userId);
        res.json({ error, data, message });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - getByUserId() - Error =", err);
        res.status(500).json({
            error: "Error al obtener el perfil por usuario",
            details: err.message
        });
    }
}

async function create(req, res) {
    try {
        const {
            user_id,
            display_name,
            bio_text,
            specialty_tags,
            website_url,
            twitter_handle,
            instagram_handle,
            status_profile,
            featured_profile
        } = req.body;

        if (!user_id || !display_name || !bio_text) {
            return res.status(400).json({
                error: 'user_id, display_name y bio_text son obligatorios',
                missingFields: {
                    user_id: !user_id,
                    display_name: !display_name,
                    bio_text: !bio_text
                }
            });
        }

        const caller = await ownUserOnly(req, res, user_id);
        if (!caller) return;

        // Web must be http(s); handles keep only the user name (a pasted profile link works too).
        const social = cleanSocialFields({ website_url, twitter_handle, instagram_handle });
        if (social.error) return res.status(400).json({ error: social.error });

        const profileData = {
            user_id,
            display_name,
            bio_text,
            specialty_tags: specialty_tags || null,
            website_url: social.data.website_url ?? null,
            twitter_handle: social.data.twitter_handle ?? null,
            instagram_handle: social.data.instagram_handle ?? null,
            status_profile: status_profile || 'draft',
            // Featuring an author is the super admins' call.
            featured_profile: roleSnapshot(caller).isSuperAdmin ? (featured_profile || false) : false
        };

        const { error, data, success } = await authorProfileController.create(profileData);

        if (error) {
            return res.status(400).json({ error, details: data });
        }

        res.json({ error, data, success });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - create() - Error =", err);
        res.status(500).json({
            error: "Error al crear el perfil de autor",
            details: err.message
        });
    }
}

async function update(req, res) {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({
                error: 'El ID del perfil es obligatorio'
            });
        }
        const caller = await ownProfileOnly(req, res, id);
        if (!caller) return;

        const {
            display_name,
            bio_text,
            specialty_tags,
            website_url,
            twitter_handle,
            instagram_handle,
            status_profile,
            featured_profile
        } = req.body;

        const updateData = {};
        if (display_name !== undefined) updateData.display_name = display_name;
        if (bio_text !== undefined) updateData.bio_text = bio_text;
        if (specialty_tags !== undefined) updateData.specialty_tags = specialty_tags;
        // Web must be http(s); handles keep only the user name (a pasted profile link works too).
        const social = cleanSocialFields({ website_url, twitter_handle, instagram_handle });
        if (social.error) return res.status(400).json({ error: social.error });
        Object.assign(updateData, social.data);
        if (status_profile !== undefined) updateData.status_profile = status_profile;
        if (featured_profile !== undefined && roleSnapshot(caller).isSuperAdmin) updateData.featured_profile = featured_profile;

        const { error, data, success } = await authorProfileController.update(id, updateData);

        if (error) {
            return res.status(400).json({ error });
        }

        res.json({ error, data, success });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - update() - Error =", err);
        res.status(500).json({
            error: "Error al actualizar el perfil",
            details: err.message
        });
    }
}

async function deleteProfile(req, res) {
    try {
        const { id } = req.params;

        if (!id) {
            return res.status(400).json({
                error: 'El ID del perfil es obligatorio'
            });
        }
        if (!(await ownProfileOnly(req, res, id))) return;

        const owner = await author_profile_model.findByPk(id, { attributes: ['user_id'] });
        const { error, data, success } = await authorProfileController.deleteProfile(id);

        if (error) {
            return res.status(404).json({ error });
        }
        // Without the profile, its photo isn't one of theirs any more.
        if (owner) await syncUserPhoto(owner.user_id);

        res.json({ error, data, success });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - deleteProfile() - Error =", err);
        res.status(500).json({
            error: "Error al eliminar el perfil",
            details: err.message
        });
    }
}

// Before the upload: the sender may change this profile's photo (their own, or a super admin).
async function ownPhotoOnly(req, res, next) {
    try {
        const owner = positiveId(req.headers['x-profile-user-id'] || req.headers['x-user-id']);
        if (!owner) return res.status(400).json({ error: 'El ID del usuario es obligatorio' });
        if (await ownUserOnly(req, res, owner)) next();
    } catch (err) {
        console.error("-> author_profile_api_controller.js - ownPhotoOnly() - Error =", err);
        res.status(500).json({ error: "Error al subir la imagen de perfil" });
    }
}

async function uploadProfileImage(req, res) {
    try {
        const userId = req.headers['x-profile-user-id'] || req.headers['x-user-id'];

        if (!userId) {
            return res.status(400).json({ error: 'El ID del usuario es obligatorio' });
        }

        if (!req.file) {
            return res.status(400).json({ error: 'No se ha proporcionado ningún archivo' });
        }

        const profile = await author_profile_model.findOne({ where: { user_id: userId } });

        if (!profile) {
            return res.status(404).json({ error: 'Perfil de autor no encontrado para este usuario' });
        }

        const previous = profile.profile_image;
        await profile.update({ profile_image: req.file.filename });
        // The photo they just uploaded is the one they use, everywhere (utils/userPhoto.js).
        const synced = await syncUserPhoto(profile.user_id, { photo_choice_user: 'magazine' });
        // Each upload has its own name (MagazineUploadMiddleware): the old file goes.
        if (previous && previous !== req.file.filename && /^author_[\w-]+\.webp$/.test(previous)) {
            fs.promises.unlink(path.join(AUTHOR_PROFILES_DIR, previous)).catch(() => {});
        }

        res.json({
            error: null,
            data: { profile_image: req.file.filename, image_user: synced?.image_user ?? null, photo_choice_user: 'magazine' },
            success: 'Imagen de perfil actualizada correctamente'
        });
    } catch (err) {
        console.error("-> author_profile_api_controller.js - uploadProfileImage() - Error =", err);
        res.status(500).json({
            error: "Error al subir la imagen de perfil",
            details: err.message
        });
    }
}

export {
    getAll,
    getAllPublished,
    getFeatured,
    getById,
    getByUserId,
    create,
    update,
    deleteProfile,
    ownPhotoOnly,
    uploadProfileImage
};
