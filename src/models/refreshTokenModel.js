const { DataTypes } = require("sequelize");
const sequelize = require("../database/db");
const User = require("./userModel");

const RefreshToken = sequelize.define(
  "RefreshToken",
  {
    id: {
      type: DataTypes.STRING,
      allowNull: false,
      primaryKey: true
    },
    token_hash: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    user_id: {
      type: DataTypes.STRING,
      allowNull: false
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false
    },
    revoked_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    is_used: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    },
    used_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    last_used_ip: {
      type: DataTypes.STRING,
      allowNull: true
    },
    last_used_user_agent: {
      type: DataTypes.STRING,
      allowNull: true
    },
    created_at: {
      type: DataTypes.STRING,
      allowNull: false
    }
  },
  {
    tableName: "refresh_tokens",
    timestamps: false,
    indexes: [{ unique: true, fields: ["token_hash"] }, { fields: ["user_id"] }]
  }
);

RefreshToken.belongsTo(User, { foreignKey: "user_id", as: "user" });
User.hasMany(RefreshToken, { foreignKey: "user_id", as: "refresh_tokens" });

module.exports = RefreshToken;
