// Trip Service giả cho test soát vé: mọi chuyến thuộc nhà xe số 3
require("express")().get("/trips/:id", (q, r) => r.json({ data: { id: +q.params.id, operator_id: 3, status: "ACTIVE" } })).listen(5102);
