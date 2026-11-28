# Extension tables follow the same rules

Customers, time, finance, portal and delivery-library tables ship from monorepo packages into the same database. They follow the same rules but change in their own packages, so ownership of their migrations does not move.
