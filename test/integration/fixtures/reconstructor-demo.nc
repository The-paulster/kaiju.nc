%
o9001(reconstructor demo)
g21g18g90g94
t606
g0x50z5
g1x0z-20f.18
g0 x50.12345 z5.
#100=0(pass counter)
#101=2(pass limit)
while[#100 lt #101]do1
#100=#100+1
g1x[40-[#100*2]]z-10f.2
end1
g0x60z10
m5
m30
%
