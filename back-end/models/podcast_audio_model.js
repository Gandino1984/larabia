// back-end/models/podcast_audio_model.js
//
// What the server works out of a podcast's audio (migration 055): its length,
// the shape of its wave (drawn by the player without downloading the audio)
// and the automatic transcript (transcriber/, controllers/podcast/). The file
// itself is one more of the magazine's audios: uploads/paisaje/audio/{id}.m4a.
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";

const podcast_audio_model = sequelize.define(
    "podcast_audio",
    {
        audio_id: {
            type: DataTypes.STRING(32),
            primaryKey: true
        },
        // Who uploaded it.
        user_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: true
        },
        duration: {
            type: DataTypes.FLOAT,
            allowNull: false,
            defaultValue: 0,
            comment: 'Seconds'
        },
        peaks: {
            type: DataTypes.JSON,
            allowNull: true,
            comment: 'The wave: loudness of each slice, 0–1'
        },
        // queued | running | ready | error
        transcript_status: {
            type: DataTypes.STRING(12),
            allowNull: false,
            defaultValue: 'queued'
        },
        // The language spoken in it.
        transcript_lang: {
            type: DataTypes.STRING(2),
            allowNull: false,
            defaultValue: 'es'
        },
        transcript_progress: {
            type: DataTypes.TINYINT.UNSIGNED,
            allowNull: false,
            defaultValue: 0
        },
        transcript_attempts: {
            type: DataTypes.TINYINT.UNSIGNED,
            allowNull: false,
            defaultValue: 0
        },
        transcript: {
            type: DataTypes.TEXT('medium'),
            allowNull: true,
            comment: 'JSON [{ s, e, t }]: seconds and text'
        },
        queued_at: {
            type: DataTypes.DATE,
            allowNull: true
        }
    },
    {
        tableName: "podcast_audios",
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [{ name: 'idx_podcast_audios_queue', fields: ['transcript_status', 'queued_at'] }]
    }
);

export default podcast_audio_model;
