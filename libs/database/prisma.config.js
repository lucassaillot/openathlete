const path = require('path');

module.exports = {
    schema: path.join("prisma", "schema"),
    migrations: {
        path: path.join("prisma", "schema", "migrations"),
    },
    views: {
        path: path.join("db", "views"),
    },
    typedSql: {
        path: path.join("db", "queries"),
    },
};
