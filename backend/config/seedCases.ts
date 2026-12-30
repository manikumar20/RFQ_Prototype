import { closeDatabase } from "../src/db/_shared/index.js";
import { createDemoCases } from "./demoCases.js";

createDemoCases()
  .then((made) => console.log(made.length ? `Sample RFQs added: ${made.join(", ")}` : "The sample RFQs are already there."))
  .catch((error) => {
    console.error("Sample RFQs failed:", error);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
