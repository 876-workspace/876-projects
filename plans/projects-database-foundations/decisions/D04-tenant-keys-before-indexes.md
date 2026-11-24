# Cross-tenant links are made impossible before indexes are added

237 links between tenant tables trust application code to keep organizations apart, the same class of mistake as the currency bug. We make those keys composite first, because the composite key also covers 99 of the 206 missing indexes and we would otherwise build indexes twice.
