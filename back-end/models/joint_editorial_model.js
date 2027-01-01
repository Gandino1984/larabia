// back-end/models/joint_editorial_model.js
//
// A joint editorial (2027-01-01): one editorial made of several texts, one
// per super admin, like a series. Its texts are editorials
// (magazine_articles.joint_editorial_id); this is what they share: its title.
// Rules: utils/jointEditorials.js. Migration 057.
import { DataTypes } from "sequelize";
import sequelize from "../config/sequelize.js";

const joint_editorial_model = sequelize.define(
    "joint_editorial",
    {
        id_joint: {
            type: DataTypes.INTEGER.UNSIGNED,
            primaryKey: true,
            autoIncrement: true
        },
        title_joint: {
            type: DataTypes.STRING(150),
            allowNull: false
        },
        // The language of its title, and its versions in the others
        // (utils/translations.js).
        lang_joint: {
            type: DataTypes.STRING(2),
            allowNull: false,
            defaultValue: 'es'
        },
        translations_joint: {
            type: DataTypes.JSON,
            allowNull: true
        },
        // Who started it.
        created_by: {
            type: DataTypes.INTEGER.UNSIGNED,
            allowNull: true
        }
    },
    {
        tableName: "joint_editorials",
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    }
);

export default joint_editorial_model;
