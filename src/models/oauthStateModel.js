const { DataTypes } = require("sequelize");
const sequelize = require("../database/db");

const OAuthState = sequelize.define(
  "OAuthState",
  {
    state: {
      type: DataTypes.STRING,
      allowNull: false,
      primaryKey: true
    },
    code_verifier: {
      type: DataTypes.STRING,
      allowNull: true
    },
    redirect_uri: {
      type: DataTypes.STRING,
      allowNull: true
    },
    auth_mode: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        isIn: [["cli", "web"]]
      }
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false
    },
    created_at: {
      type: DataTypes.STRING,
      allowNull: false
    }
  },
  {
    tableName: "oauth_states",
    timestamps: false
  }
);

module.exports = OAuthState;
