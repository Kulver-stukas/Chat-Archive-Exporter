'use strict';
// Historical snapshots remain pinned; current runtime is compared to the accepted stable release.
require('./runtime-release-baseline').verify();
console.log('PASS: immutable historical fixtures, exact stable runtime delta, reviewed passive request-observation permission');
