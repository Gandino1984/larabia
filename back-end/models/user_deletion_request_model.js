// back-end/models/user_deletion_request_model.js
//
// A super admin has asked to delete the account of a paying member: it ends
// their fee in Stripe, so every super admin has to approve it (2026-12-29;
// controllers/user/user_deletion_controller.js). One per account. Who has
// approved it: content_approvals, kind 'user', item_id = the account's id.
// The row goes with the account, or when the request is turned down or
// withdrawn. Accounts that pay no fee are deleted without one. Migration 056.
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";
import user_model from "./user_model.js";

const user_deletion_request_model = sequelize.define(
    "user_deletion_request",
    {
        id_request: {
            type: DataTypes.INTEGER.UNSIGNED,
            primaryKey: true,
            autoIncrement: true
        },
        user_id: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false,
            references: { model: 'user', key: 'id_user' },
            onDelete: 'CASCADE'
        },
        requested_by: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: false
        },
        // Why (optional): the other super admins read it.
        reason_request: {
            type: DataTypes.STRING(500),
            allowNull: true
        }
    },
    {
        tableName: "user_deletion_requests",
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false,
        indexes: [
            { unique: true, fields: ['user_id'], name: 'uq_user_deletion_request' }
        ]
    }
);

user_deletion_request_model.belongsTo(user_model, { foreignKey: 'user_id', as: 'user', onDelete: 'CASCADE' });

export default user_deletion_request_model;
