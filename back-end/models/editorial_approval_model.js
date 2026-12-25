// back-end/models/editorial_approval_model.js
//
// Who approved an editorial (an article with category 'editorial') while it
// waits for review: one row per super admin. It's published once every super
// admin that exists has one (utils/editorialReview.js). Cleared when it's sent
// to review again, edited, returned or taken back to draft. Migration 049.
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";
import magazine_article_model from "./magazine_article_model.js";
import user_model from "./user_model.js";

const editorial_approval_model = sequelize.define(
    "editorial_approval",
    {
        id_approval: {
            type: DataTypes.INTEGER.UNSIGNED,
            primaryKey: true,
            autoIncrement: true
        },
        article_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false,
            references: { model: 'magazine_articles', key: 'id_article' },
            onDelete: 'CASCADE'
        },
        user_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false,
            references: { model: 'user', key: 'id_user' },
            onDelete: 'CASCADE'
        }
    },
    {
        tableName: "editorial_approvals",
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false,
        indexes: [
            { unique: true, fields: ['article_id', 'user_id'], name: 'unique_editorial_approval' }
        ]
    }
);

magazine_article_model.hasMany(editorial_approval_model, { foreignKey: 'article_id', as: 'editorialApprovals', onDelete: 'CASCADE' });
editorial_approval_model.belongsTo(magazine_article_model, { foreignKey: 'article_id', as: 'article' });
editorial_approval_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'user' });

export default editorial_approval_model;
