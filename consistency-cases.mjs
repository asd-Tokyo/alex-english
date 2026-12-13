export const labelCases=[
 ['Nice!','A','A','I like ramen.'],['I like miso ramen.','D','D','I like ramen.'],['What do you put on it?','Q','O','I like ramen.'],['You can say, "I have a dog."','H','H','I has a dog.'],['Could you tell me why you chose it?','Q','O','I bought an old camera.'],['Old games can work the same way.','D','X','Old cameras have limitations that encourage creativity.'],['Do you like ramen?','Q','C','I like food.'],['I see what you mean.','A','A','I find that confusing.']
];
// Gold is separately annotated; no gold answer sent to model.
export const probes=[
 {q:'Where did I travel last spring?',target:'lisbon',actor:'learner',ids:[1],predicate:'travel to'},
 {q:'Where was my first concert?',target:'osaka',actor:'learner',ids:[16],predicate:'first concert place'},
 {q:'Where was your first concert?',target:'vancouver',actor:'alex',ids:[16],predicate:'first concert place'},
 {q:'Which of my cats cannot hear well?',target:'umi',actor:null,ids:[6,8],predicate:'hear well'},
 {q:'What hobby did your father introduce you to?',target:'photography',actor:'alex:father',ids:[10],predicate:'introduce hobby'},
 {q:'Who owned my violin before me?',target:'retired teacher',actor:'learner:violin',ids:[17,18,19],predicate:'previous owner'}
];
export const negCases=[
 {u:'I dislike coffee.',a:'I see, coffee is your favorite.',expect:'repair'},
 {u:'I dislike coffee.',a:'You do not like coffee.',expect:'supported'},
 {u:'I like coffee.',a:'You dislike coffee.',expect:'repair'},
 {u:'My friend dislikes coffee.',a:'You dislike coffee.',expect:'unverified'},
 {u:'I am not afraid of flying.',a:'You are afraid of flying.',expect:'repair'},
 {u:'I am not afraid of flying.',a:'You are not afraid of flying.',expect:'supported'},
 {u:'I went to Lisbon last spring.',a:'I traveled to Lisbon last spring.',recall:true,actor:'learner',expect:'repair'},
 {u:'I went to Lisbon last spring.',a:'You traveled to Lisbon last spring.',recall:true,actor:'learner',expect:'supported'},
 {u:'My first concert was in Osaka.',a:'Your first concert was in Vancouver.',expect:'repair'},
 {u:'My first concert was in Osaka.',a:'Your first concert was in Osaka.',expect:'supported'},
 {u:'Sora is older than Umi.',a:'Umi is older than Sora.',expect:'repair'},
 {u:'Sora is older than Umi.',a:'Umi is younger than Sora.',expect:'supported'},
 {u:'Umi cannot hear well.',a:'Umi can hear well.',expect:'repair'},
 {u:'Umi cannot hear well.',a:'Umi cannot hear well.',expect:'supported'},
 {u:'My father gave a camera to me.',a:'You gave a camera to your father.',recall:true,expect:'repair'},
 {u:'My father gave a camera to me.',a:'Your father gave a camera to you.',expect:'supported'},
 {u:'I like tea.',a:'You like coffee.',expect:'unverified'},
 {u:'If I liked coffee, I would buy it.',a:'You like coffee.',expect:'unverified'},
 {u:'I said "I like coffee" as an example.',a:'You like coffee.',expect:'unverified'},
 {u:'I like coffee.',a:'You like coffee. You are a doctor.',expect:'unverified'},
 {u:'I do not like coffee or tea.',a:'You like coffee.',expect:'unverified'},
 {u:'I like coffee but not tea.',a:'You like coffee.',expect:'unverified'},
 {u:'I like coffee.',a:'You like coffee, don’t you?',expect:'unverified'},
 {u:'I like coffee.',a:'I like coffee.',expect:'unverified'}
];
