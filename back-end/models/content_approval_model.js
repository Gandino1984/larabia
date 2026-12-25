// back-end/models/content_approval_model.js
//
// Who has approved something waiting for review — an article (editorials
// included), a project, a workshop or open call, a Galería exhibition: one
// row per super admin (kind + item_id + user_id). It's published once EVERY
// super admin that exists has one (utils/review.js). Cleared when it's sent
// to review again, edited, returned or taken back to draft. Migration 050
// (it replaces editorial_approvals, migration 049).
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";
import user_model from "./user_model.js";

const content_approval_model = sequelize.define(
    "content_approval",
    {
        id_approval: {
            type: DataTypes.INTEGER.UNSIGNED,
            primaryKey: true,
            autoIncrement: true
        },
        // 'article' | 'project' | 'workshop' | 'exhibition'
        kind: {
            type: DataTypes.STRING(20),
            allowNull: false
        },
        item_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false
        },
        user_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false,
            references: { model: 'user', key: 'id_user' },
            onDelete: 'CASCADE'
        }
    },
    {
        tableName: "content_approvals",
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false,
        indexes: [
            { unique: true, fields: ['kind', 'item_id', 'user_id'], name: 'unique_content_approval' }
        ]
    }
);

content_approval_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'user' });

export default content_approval_model;
