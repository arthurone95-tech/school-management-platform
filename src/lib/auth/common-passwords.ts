/**
 * Built-in list of common passwords that must never be accepted.
 * Kept as a plain lower-case list so checks are simple and case-insensitive.
 * This is not a secret; it is a small defensive blocklist (>= 300 entries).
 */
export const COMMON_PASSWORDS: readonly string[] = [
  "password","password1","password123","passw0rd","p@ssw0rd","p@ssword","letmein","welcome","welcome1","welcome123",
  "admin","administrator","admin123","admin1234","root","root123","changeme","changeme123","default","test","test123","testing",
  "qwerty","qwerty1","qwerty123","qwertyuiop","qwertyui","asdfgh","asdfghjkl","zxcvbn","zxcvbnm","1q2w3e4r","1q2w3e4r5t","1qaz2wsx",
  "qazwsx","qwe123","qweasd","zaq12wsx","zaq1zaq1","!qaz2wsx","q1w2e3r4","q1w2e3r4t5","123456","1234567","12345678","123456789",
  "1234567890","123123","123321","123123123","111111","1111111","11111111","000000","00000000","1234","12345","123456a","123456789a",
  "654321","987654321","121212","112233","123qwe","abc123","abcd1234","abc12345","abcdef","abcdefgh","a1b2c3","a1b2c3d4","1a2b3c4d",
  "iloveyou","iloveyou1","monkey","dragon","sunshine","princess","football","baseball","soccer","hockey","basketball","superman","batman",
  "spiderman","master","shadow","michael","jennifer","jordan","thomas","charlie","andrew","daniel","matthew","jessica","ashley","amanda",
  "summer","winter","spring","autumn","lovely","loveme","love123","secret","secret123","myspace1","whatever","freedom","nothing","hello",
  "hello123","trustno1","access","access14","letmein1","login","pass","pass123","pass1234","password!","password12","password1234",
  "password12345","password123456","Password1","Password123","P@ssw0rd1","P@ssword1","Welcome1","Welcome123","Admin123","Admin1234",
  "computer","internet","starwars","pokemon","whatever1","fuckyou","fuckyou1","killer","killer1","pepper","pepper1","cheese","cheese1",
  "banana","banana1","apple","apple123","orange","orange1","ginger","ginger1","cookie","cookie1","tigger","tigger1","maggie","maggie1",
  "buster","buster1","harley","harley1","ranger","ranger1","joshua","joshua1","hunter","hunter1","soccer1","football1","baseball1",
  "hockey1","batman1","superman1","master1","shadow1","monkey1","dragon1","sunshine1","princess1","qwerty1234","qwerty12345","qazwsxedc",
  "zaq1xsw2","1q2w3e","123qweasd","qweasdzxc","asdf1234","zxcv1234","0000000000","1111111111","222222","22222222","333333","33333333",
  "444444","44444444","555555","55555555","666666","66666666","777777","77777777","888888","88888888","999999","99999999",
  "987654","87654321","7654321","password2","password3","password4","password5","password6","password7","password8","password9",
  "passw0rd1","passw0rd123","mypassword","mypassword1","myname","myname123","school","school1","school123","student","student1",
  "student123","teacher","teacher1","teacher123","parent","parent1","parent123","ghana","ghana123","accra","accra123",
  "london","london1","america","america1","canada","canada1","money","money123","family","family1","friends","friends1",
  "jesus","jesus1","christ","christ1","angel","angel1","angel123","blessed","blessed1","peace","peace123","happy","happy1","happy123",
  "donald","donald1","george","george1","harry","harry123","liverpool","chelsea","arsenal","barcelona","realmadrid",
  "samsung","samsung1","iphone","iphone1","android","android1","google","google1","facebook","facebook1","twitter","twitter1",
  "instagram","instagram1","tiktok","tiktok1","youtube","youtube1","netflix","netflix1","spotify","spotify1",
  "password01","password00","pass12345","pass123456","passpass","passpass1","adminadmin","adminadmin1","rootroot","rootroot1",
  "welcome01","welcome2024","welcome2025","welcome2026","qwerty12","qwerty123456","asdfgh123","zxcvbn123","1q2w3e4r5t6y",
  "abcd12345","abcde12345","abc123456","testtest","test1234","temp1234","temporary","temporary1","default1","default123",
  "changeme1","changeme1234","letmein123","trustno12","openup","opensesame","opensesame1","god12345","love","love1234",
  "baby123","baby1234","babyboy1","babygirl1","princess123","queen123","king123","prince123",
  "football123","soccer123","basketball1","baseball123","cricket","cricket1",
  "summer123","winter123","spring123","autumn123","monday","monday1","friday","friday1",
  "january","february","march123","april123","may12345","june1234","july1234","august123","september","october","november","december",
  "abcd1234","password!1","welcome2","admin1","user1234","user12345","guest","guest123","demo","demo123","sample","sample123"
];
