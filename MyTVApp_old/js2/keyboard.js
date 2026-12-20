var VK ={
	pos:[2,7],
	last:[0,0],
	last2:[0,0],
	shift:0,
	req_id:0,
	qSelect:-1,
	select:-1,
	quicks:[],
	hS:{},
	Keyboard:null,
	UrlSearch:null,
	focus:null,  
	US:[ // US Standard Keyboard
		       [["1", "!"], ["2", "="], ["3", "#"], ["4", "$"], ["5", "%"], ["6", "^"], ["7", "&"], ["8", "*"], ["9", "("], ["0", ")"],   ["http://staticdata.appinfo.su/staticfiles/fimg/copy.png"],["http://staticdata.appinfo.su/staticfiles/fimg/paste.png"], ["http://staticdata.appinfo.su/staticfiles/fimg/clear.png"], ["_ST_backspace.png"], ["http://staticdata.appinfo.su/staticfiles/fimg/return.png"]],
		       [["q", "Q"], ["w", "W"], ["e", "E"], ["r", "R"], ["t", "T"], ["y", "Y"], ["u", "U"], ["i", "I"], ["o", "O"], ["p", "P"], ["[", "{"], ["]", "}"],["@", "-"],[":", "+"],["_ST_international.png"]],
		       [["\\", "|"], ["a", "A"], ["s", "S"], ["d", "D"], ["f", "F"], ["g", "G"], ["h", "H"], ["j", "J"], ["k", "K"], ["l", "L"], ["_", ";"], ["'", '"'],["/", "?"], ["_ST_enter.png"]],
		       [["+", "#"], ["z", "Z"], ["x", "X"], ["c", "C"], ["v", "V"], ["b", "B"], ["n", "N"], ["m", "M"], [",", "<"], [".", ">"],  ["http://staticdata.appinfo.su/staticfiles/fimg/left.png"], ["http://staticdata.appinfo.su/staticfiles/fimg/right.png"], ["_ST_space.png"],["_ST_shift.png"]],
		       ],
	Kir:[ // Russian Standard Keyboard
		       [["1", "!"], ["2", '"'], ["3", "\u2116"], ["4", ";"], ["5", "%"], ["6", ":"], ["7", "?"], ["8", "*"], ["9", "("], ["0", ")"],   ["http://staticdata.appinfo.su/staticfiles/fimg/copy.png"],["http://staticdata.appinfo.su/staticfiles/fimg/paste.png"], ["http://staticdata.appinfo.su/staticfiles/fimg/clear.png"], ["_ST_backspace.png"], ["http://staticdata.appinfo.su/staticfiles/fimg/return.png"]],
		       [["\u0439", "\u0419"], ["\u0446", "\u0426"], ["\u0443", "\u0423"], ["\u043A", "\u041A"], ["\u0435", "\u0415"], ["\u043D", "\u041D"], ["\u0433", "\u0413"], ["\u0448", "\u0428"], ["\u0449", "\u0429"], ["\u0437", "\u0417"], ["\u0445", "\u0425"], ["\u044A", "/"],["@", "-"],[":", "_"],["_ST_international.png"]],
		       [["ф", "Ф"], ["\u044B", "І"], ["\u0432", "\u0412"], ["\u0430", "\u0410"], ["\u043F", "\u041F"], ["\u0440", "\u0420"], ["\u043E", "\u041E"], ["\u043B", "\u041B"], ["\u0434", "\u0414"], ["\u0436", "\u0416"], ["\u044D", "є"], ["і", "ї"],["+", "\u0401"], ["_ST_enter.png"]],
		       [["\u044F", "\u042F"], ["\u0447", "\u0427"], ["\u0441", "\u0421"], ["\u043C", "\u041C"], ["\u0438", "\u0418"], ["\u0442", "\u0422"], ["\u044C", "\u042C"], ["\u0431", "\u0411"], ["\u044E", "\u042E"], [".", ","],["http://staticdata.appinfo.su/staticfiles/fimg/left.png"], ["http://staticdata.appinfo.su/staticfiles/fimg/right.png"], ["_ST_space.png", "_ST_space.png"], ["_ST_shift.png"]],
	],
	handler:function(key){
		var c=this;
		switch(key)
        {
		case VK_0:VK.enter(0);break;
		case VK_1:VK.enter(1);break;
		case VK_2:VK.enter(2);break;
		case VK_3:VK.enter(3);break;
		case VK_4:VK.enter(4);break;
		case VK_5:VK.enter(5);break;
		case VK_6:VK.enter(6);break;
		case VK_7:VK.enter(7);break;
		case VK_8:VK.enter(8);break;
		case VK_9:VK.enter(9);break;
		case VK_DOWN:
			console.log("VK_DOWN "+Main.GL["keyboard"]);
			if(VK.pos[0]==3||VK.qSelect>-1||Main.GL["keyboard"]=="system"){
        		if(c.quicks.length>0){
        			VK.qSelect++;
        			c.quickList();
        			if(VK.qSelect==c.quicks.length-1&&VK.pos[0]==3) VK.pos[0]++;
        		}
        		else VK.pos[0]++;
        	}
        	else VK.pos[0]++;
			VK.setpos(1);
       break;
       case VK_UP:
        	if(VK.pos[0]==0||VK.qSelect>-1||Main.GL["keyboard"]=="system"){
        		if(c.quicks.length>0){
        			VK.qSelect--;
        			c.quickList();
        			if(VK.qSelect==-1&&VK.pos[0]==0) VK.pos[0]--;
        		}
        		else VK.pos[0]--;
        	}
        	else VK.pos[0]--;
        	VK.setpos(1);
       break;
		case VK_LEFT:
			VK.pos[1]--;
			VK.setpos();
		break;
		case VK_RIGHT:
			VK.pos[1]++;
			VK.setpos();
		break;
        case VK_ENTER:
        	if(VK.qSelect==-1) VK.enter(VK.Keyboard[VK.pos[0]][VK.pos[1]][VK.shift]);
        	else {
        		VK.enter("Enter");
        		c.quickList(-1);
        		VK.pos[0]=2;
        		VK.pos[1]=13;
        		VK.setpos();
        	}
        break; 
                case VK_G:
                case VK_GREEN:
                case 35:
                	if(["playlist_url"].indexOf("allsearch.php")>0) Main.ShowMenuPlay("cmdSetSearch");
                	else VK.enter("_ST_international.png");
                break;
               // case VK_B:
                case VK_BLUE:
                	VK.enter("_ST_enter.png");
                break;
                case 46:
                case VK_YELLOW:
                	c.clearQuick();
                
                break;
                case VK_RED:
                	VK.enter("_ST_backspace.png");
                break;           		
                case VK_BACK :
    			case 220:
    				c.close();
                break;
                default:
                	console.log(key+"="+String.fromCharCode(key));
                	if((key>=65&&key<=90)||(key>=186&&key<=222)||key==32||key==8||key==46){
                	  var s="";    
                	  if (key == 46){
                		  VK.enter("_ST_backspace.png");
                		  return;
                	  }
                	  
                	  if (key == 186) s = ";"; // semi-colon
        		      if (key == 187) s = "="; // equal-sign
        		      if (key == 188) s = ","; // comma
        		      if (key == 189) s = "-"; // dash
        		      if (key == 190) s = "."; // period
        		      if (key == 191) s = "/"; // forward slash
        		      if (key == 192) s = "`"; // grave accent
        		      if (key == 219) s = "["; // open bracket
        		      if (key == 220) s = "\\"; // back slash
        		      if (key == 221) s = "]"; // close bracket
        		      if (key == 222) s = "'"; // single quote
                		if(VK.Keyboard[1][0][0]=="q"){
                			if(s=="") s=String.fromCharCode(key).toLowerCase();                			
                		}
                		else{
                			
                			var from="qwertyuiop[]asdfghjkl;'zxcvbnm,./".split("");
                			var dest="йцукенгшщзхъфывапролджэячсмитьбю.".split("");
                			console.log(from);
                			if(s=="") s=String.fromCharCode(key).toLowerCase();

                			s=replaceArray(s,from,dest);
                		}
                		
                		//if(VK.shift) s=s.toUpperCase();
                		//if(s!="") VK.enter(s);
                	}

                break;
        }
	},
	render:function(){
		if($_("keyboard")){
		  var html='';
		  for (i in VK.Keyboard) {
			  for (j in VK.Keyboard[i]) {
				  if(VK.Keyboard[i][j].length==1) var vshift=0;
				  else vshift=VK.shift;
				  var but=VK.Keyboard[i][j][vshift];
				  if(but.indexOf("_ST_")==0||but.indexOf("http")==0) var pbut="<img src='"+_img(but)+"'>";
				  else pbut=but;
				  
				  if(but.indexOf("international.png")>0) var cl="green";
				  else if(but.indexOf("backspace.png")>0) cl="#ce0d0d";
				  else if(but.indexOf("enter.png")>0) cl="blue";
				  else if(but.indexOf("clear.png")>0) cl="#e9d737";
				  else cl="";			   
				  if(cl!="") pbut="<span style='border-radius:2px;position: absolute;padding: 5px; margin: 39px 3%;background: "+cl+";'></span>"+pbut;
				  
				  html+="<div onmousemove=\"VK.set(["+i+","+j+",-1]);\" " +
				  		"onclick=\"VK.enter('"+but+"');\" id='kb"+i+""+j+"' style='margin:1px;padding: 0.1% 0%; border-radius:6px;float:left;font-size: 170%;width:6%;height:22%;overflow:hidden;'>"+
				  		pbut+"</div>";
			  }
			  html+="<br clear='both' />";
		  }
		  $_inner("keyboard",html);
		  VK.setpos();
		}
  },
  arLast:function(str){
	var c=this;
	var s=[];
	for(var i in enteresObj){
	  	if(String(enteresObj[i]["n"]).indexOf(str)==0) s.push({"q":enteresObj[i]["n"],"type":"last","img":"_ST_history.png","id":i,"source":"История"});	  	
	  	if(str==""&&s.length>10&&c.presearch) break;
	}
  	if(str!=""&&c.presearch){
		for(var i in historyObj){
			if(String(historyObj[i]["title"]).indexOf(str)==0){
				s.push({"q":historyObj[i]["title"],"xml_url":historyObj[i]["xml_url"],"type":"history","img":historyObj[i]["icon"],"source":"История"});
	  		}
	  	}
  	}
  	return s;
   },
   clearQuick: function(){
	   var c=this;
	   if($_(c.id).value!=""&&c.qSelect==-1) $_(VK.id).value="";		
	   else if(c.qSelect==-1) c.delQuick("page");		
	   else c.delQuick(gV(c.quicks[c.qSelect],"id"));
	   c.quickGet($_(VK.id).value);
	},
	delQuick:function(id){
		var c=this;
		if(id=="page"){
			var nx=0;
			for(var i in c.quicks){
				if(gV(c.quicks[i],"id")!="") {
					enteresObj.splice(c.quicks[i]["id"]-nx,1);
					nx++;
				}
			}
			Main.inf("Удалено "+nx+" значений с истории вводов",1500);
		}
		else if(id!=""){
			enteresObj.splice(id,1);
			Main.inf("Удалено 1 элемент с истории вводов",1500);
		}
		else Main.inf("Удалить можно только значение с вашей истории вводов!",1500);
		Main.writeFile("enteres",JsonSerialize(enteresObj));
	},
  quickList:function(n){
	var c=this;
	if($_("presearch")){
		if(n!=null) c.qSelect=n;
		if(c.qSelect < -1) c.qSelect=c.quicks.length-1;
		if(c.qSelect>c.quicks.length-1) c.qSelect=-1;
	
		if(c.qSelect==-1) {
			$_("presearch").style.borderColor="transparent";
			$_(c.id).style.border="2px solid #65D0E4";
		}
		else {
			$_("presearch").style.borderColor="#65D0E4";
			$_(c.id).style.border="2px solid transparent";
		}
		for (var i = 0; i < c.quicks.length; i++)
		{
			$_("menuCh"+i).style.backgroundColor=( ( gV(c.quicks[i],"type")=="se"&& (c.qSelect==-1||c.qSelect==i) )?"#465057":"");
			$_("menuCh"+i).style.color=(i==c.qSelect?"orange":"white");
		}
	}
  },
  quickParse:function(list,data,sourc){
	var c=this;
	_.each(data,function(w){
		if(w.q){
			w.source=(w.source||sourc);
			w.type=(w.type||"text");
			list.push(w);
		}
		else if(typeof w=="string") list.push({"q":gV(w),"type":"text","source":sourc});
	});
	return list;
  },
  quickRender:function(list,reqid,load){
	var c=this,max=16;
	console.log("quickRender "+reqid+"/"+c.req_id+" "+load);
	console.log(list);
	console.trace();
	if(reqid==c.req_id){
		c.quicks=[];		
		console.log(list);
		$_inner("presearch","");
		$_inner("MenuCh","");
		var menuCh="",ex=";",dop="",qtypes={},hmenu=Math.floor(c.pheight/max);
		if(c.str==""){	
			list=_.filter(list,function(v){ return !is_xxx(gV(v,"q")); });
		}
		if(_.size(list)>max){
			_.each(list,function(w){
				if(qtypes[w["type"]]) qtypes[w["type"]]++;
				else qtypes[w["type"]]=1;
			});
			console.log(qtypes);
			var r=_.size(list)-max;
			var rr=Math.floor(r/_.size(qtypes))
			var razn=r-rr*_.size(qtypes);
			var nd=0;
			var last;
			_.each(_(qtypes).chain().pairs().sortBy(_.last).value(),function(w){
				console.log(w);
				last=w[0];
				qtypes[last]-=rr-nd;
				nd=0;
				if(qtypes[last]<1){
					qtypes[last]=1;
					nd=1;
				}
			});
			qtypes[last]-=razn;
			console.log(qtypes);
		}
		nd=0;
		_.each(list,function(w){
			if(w.q){
				w.q=w.q.replace(/<.*?>/g,"");
				if(ex.indexOf(";"+w["q"]+gV(w,"type")+";")==-1){
					if(typeof qtypes[w["type"]]!="undefined"){
						if(qtypes[w["type"]]){
							qtypes[w["type"]]--;
						}
						else if(nd) nd--;
						else return;
					}
					if(c.quicks.length<max){
						menuCh+="<div id='menuCh"+c.quicks.length+"' style='width: 100%;height:"+hmenu+"px;white-space: nowrap;overflow:hidden;font-size:85%;' onclick=\"VK.enter('Enter');\" onmousemove=\"VK.quickList("+c.quicks.length+");\" onclick=\"VK.enter('Enter');\">";
						if(gV(w,"img")!="") menuCh+='<img onerror="onImgError(this)" src="'+_img(w["img"])+'" style="float:left;width:'+Math.ceil((hmenu-2)*1.5)+'px;height:'+(hmenu-2)+'px;padding-top:2px;padding-right:3px;">';
		
						if(gV(w,"source")) menuCh+="<div style='float:right;color:gray;overflow:hidden;font-size:90%;margin-top:0px;'>"+gV(w,"source")+"</div>";
						
						menuCh+="<div style='font-size:80%;width: auto;overflow:hidden;margin-top: 0px;padding:0px 3px;'>"+w["q"];
						menuCh+="</div></div>";
						ex+=w["q"]+gV(w,"type")+";";
						c.quicks.push(w);
					}
				}
				else nd++;				
			}
		});
		if(load&&c.quicks.length<12) menuCh+="<div style=''><center><img src='"+_img("_ST_b_loading.gif")+"' width=25 /></center></div>";
		$_inner("presearch","<div onmouseout=\"VK.quickList(-1);\" id='PreSearch' style='background-color:#323c42;border:2px solid transparent;padding:0px 3px;'>"+menuCh+"</div>");
		c.quickList();	
	}
  },
  quickGet:function(str){
	  var c=this;
	  try{
		var load=0;
		c.str=str=parseHtmlEnteties(str);
		c.req_id++;
		var reqid=c.req_id;
		console.log("quickGet="+str+" /"+reqid);		
		$('#'+c.id).get(0).scrollLeft = $('#'+VK.id).get(0).scrollWidth;
		VK.qSelect=-1;	
		var list=c.arLast(str);
		if(c.presearch){
			var u=sU(c.presearch,"client=3&presearch="+str);
			if(str=="") var sso="Топ запросов";
			else sso="";
			var hico=30;
			if(gV(c.pq.el,"playlist_url")=="searchEngines"){
				if($_("icoedit")==null) $_inner("icosearch",'<img id="icoedit" align="left" style="    margin: 1px 3px;width:'+hico+'px;height:'+hico+'px;" onerror="onImgError(this,\'ico_edit\');" src="'+_img(getDefaultSE()["logo"])+'" >');
				if(str!="") {
					var xd=getDefaultSE();
					if(str.match(/^(http|www\.|html:\/\/)/)) {
						list.unshift({"q":str,"type":"se","img":_img("_ST_urls.png"),"source":' - _FPOpen link_'});
						$_inner("icosearch",'<img align="left" style="width:42px;height:36px;position:absolute;" src="'+_img("_ST_urls.png")+'" >');
					}
					else list.unshift({"q":str,"type":"se","img":_img(xd["logo"]),"source":' - '+"_FPSearch_ _FPin_ "+xd["title"]});
				}
			}
			else if($_("icoedit")==null) $_inner("icosearch",'<img id="icoedit" align="left" onerror="this.src=\''+ico_edit+'\';" style="width:'+hico+'px;height:'+hico+'px;position:absolute;" src="'+gV(curPage.curCh,"logo_30x30")+'" >');
			
			
			if(!c.hS[u]){
				load=1;
				uHelper.create("directnoheader").getI(u).parse=function(s){
					try{
						data=JsonParse(gV(s));					
						if(data!=null){
							c.hS[u]=data;	
							list=c.quickParse(list,c.hS[u],sso);
						}					
						c.quickRender(list,reqid);
					}
					catch(e){
						console.log(e);
						Main.popUp('Err quick format [{q:"text"},...]<br>'+e.message, 2500);
					}
				}
			}
			else list=c.quickParse(list,c.hS[u],sso);
		}
		c.quickRender(list,reqid,load);		
	}
	catch(e){
		console.log(e);
		Main.popUp("Err quick data "+e.message, 1200);
	}
  },
  addSystem:function(){
	  var c=this;
	  c.focus.focus();
	  if(VK.focus.value!="") setCaretPosition(VK.focus.value.length);
 	 
	  VK.focus.addEventListener("keydown", function(event) {
		  var key = event.keyCode || event.keycode || event.which;
		  console.log(event);
		  if (key == VK_LEFT||key == VK_RIGHT){
			  if(VK.qSelect!=-1)  c.complete(VK.focus.value);
		  }
		  else if (key == VK_BACK||key == 27||(key==8&&VK.focus.value=="")){
			   setTimeout("VK.close(1);	",100);
		  }
		  else if (key == VK_DOWN||key == VK_UP){
			  event.preventDefault();
			  if (key == VK_DOWN) c.qSelect++;
			  else c.qSelect--;
			  c.quickList();
		  }
		  else if (key === 13) {
			  if(Main.build>=7||1){
				  event.preventDefault();
				  setTimeout(function(){
					  c.complete(c.focus.value);
				  },150);
			  }
		  }
	  });		  
	  
	  c.focus.oninput=function() {
		  console.log("change");
		  if(1) {
			  if(VK.qSelect!=-1)  c.complete(c.focus.value);
			  c.quickList(-1);
			  c.quickGet(c.focus.value);
		  }
	  };
  },
  open:function(pq){
	try{
		var c=this;
		console.log("ShowVK");
		console.log(pq);
		console.trace();
		getwh();
		c.quicks=[];		
		if(!pq.el) pq.el=curCh();
		c.select=getSelect();
		c.pq=pq;
		c.type=c.pq.type||gV(c.pq.el,"type")||"";
		c.title=c.pq.title||gV(c.pq.el,"title")||"";
		
		c.search_on=c.pq.search_on||gV(c.pq.el,"search_on");
		if(c.search_on=="search_on"||c.search_on=="") c.search_on="_FPVvediteText_";
		
		c.inputId=c.pq.inputId||gV(c.pq.el,"inputId")||"";
		if(gV(c.pq.el,"presearch").indexOf("http")!=0){
			if(typeof c.pq.el["search"]=="object"||c.title.match(/(ошук|arch|оиск|poisk|искат|find|найти|)/i))
				c.pq.el["presearch"]="http://omnibox.spiderxml.com/?type=auto";
		}
		if(gV(c.pq.el,"presearch").indexOf("http")==0) c.presearch=gV(c.pq.el,"presearch");
		else c.presearch=null;
		
		$_("vk").style.width=(innerW-150)+"px";
		$_("vk").style.fontSize=(0.0347*innerH).toFixed(0)+'px';
		if(c.Keyboard==null) {
			if(gV(c.pq.el,"playlist_url")=="cmdEnterlist") c.Keyboard=VK.US;
			else c.Keyboard=c.Kir;
		}
				
		var gtitle="";
		if(c.type!="omnibox") {
			if($_("ch"+c.select)) $_("ch"+c.select).style.visibility="hidden";
			gtitle="<div style='background-color: #323c42;white-space: nowrap;'>"+c.search_on+
			(c.title!=""?" ("+c.title.replace(/<.*?>/g,"")+")":"")+"</div>";			
		}
		var hvk=Math.ceil(((100/Main.GL["zoom"])*0.95*0.65*innerH)-35);
		var html='<div style="font-size:'+(10000/Main.GL["zoom"]).toFixed(0)+'%'+';height: '+hvk+'px;margin-top:35px;border-radius:8px;width:97.3%;text-align: left;overflow:hidden;zoom:'+Main.GL["zoom"]+'%;">'+
		  gtitle+
			   '<div style="margin: 0px; background-color: #eeeeee;width:auto;text-align: left;"><span id="navinfo2" style="float:left;color:gray;">'+gV($_("navinfo2"),"innerHTML")+'</span>'+
			   '<span id="icosearch" style="float:right;height:36px;width:36px;"></span><div style="overflow: hidden;">';
		if(Main.GL["keyboard"]=="system") html+='<form onsubmit="VK.onkeyb(this); return false;"><input id="search" type="text" style="height:32px;padding: 0px;width: 98%; border: 2px solid rgb(101, 208, 228);font-size: 25px;"></form>';
		else html+='<input onfocus="this.blur();" id="search" type="text" style="height:32px;padding: 0px;width: 98%; border: 2px solid rgb(101, 208, 228);font-size: 25px;"  readonly />';
		c.pheight=hvk-36;
		html+='</div></div><div id="presearch" style="height:'+c.pheight+'px;overflow:hidden;"></div> </div>';
	
		if(Main.GL["keyboard"]!="system") html+='<div id="keyboard" style="height: '+Math.ceil(0.95*0.35*(innerH-35))+'px;position: absolute; width: 100%;bottom:0px;"></div>';
		$_inner("vk",html);
		
		$_("vk").style.display="block";
		c.id="search";
		c.focus=$_(c.id);
		c.focus.value=c.pq.value||gV(c.pq.el,"value");
		handler="vk";
		if(c.type=="password") {
			c.presearch=null;
			c.focus.type=c.type;
		}
		c.quickGet(gV(c.pq.el,"value"));		  
		if(Main.GL["keyboard"]=="system") c.addSystem();
		else c.render();
	  }
	  catch(e){
		  console.log(e);
		  Main.popUp("Err keyboard "+e.message)
	  }
  },
  onkeyb:function(t){
	  console.log("onkeyb");
	  if(Main.GL["keyboard"]=="system") setTimeout("VK.complete(VK.focus.value)",150);	  
  },
  enter:function(str){
	  var c=this;
	  console.log("VK "+str);
	  str=String(str);
	 
	  if(str.length==1){
		  if(Main.GL["keyboard"]=="system") {
			  console.log("VKsystem ret");
		  	return;
		  }
		  VKinsert(str);
		  if(VK.shift==1){
			  VK.shift=0;
			  VK.render();
		  }
		  console.log("VKE "+VK.focus.value);
		  c.quickGet(VK.focus.value);
	  }
	  else{
		  if(str.indexOf("return.png")>0) str="Close";
		  else if(str.indexOf("clear.png")>0) {
			c.clearQuick();
			return;
		  }
		  else if(str.indexOf("copy.png")>0){
			  //if(Main.build>=7) andr.exec(JSON.stringify({ "type":"clipboard","mode":"set", "text": VK.focus.value } ));
			  VK.copy=VK.focus.value;
			  copyToClipboard(VK.id);
			  return;
		  }
		  else if(str.indexOf("paste.png")>0) {
			  var text = "";
			  if(Main.build>=7) text=andr.exec('{"type":"clipboard","mode":"get"}');
			  else if (window.clipboardData) text = window.clipboardData.getData("Text");
			  else if (event.originalEvent && event.originalEvent.clipboardData) text = event.originalEvent.clipboardData.getData("Text");
			  if(text!="") VKinsert(text);
			  else VKinsert(gV(VK.copy));
			  return;
		  } 
		  else if(str.indexOf("left.png")>0) {
			  setCaretPosition(VK.focus.selectionStart-1);
			  return;
		  }
		  else if(str.indexOf("right.png")>0) {
			  setCaretPosition(VK.focus.selectionStart+1);
			  return;
		  }
		  switch(str){
		  	case "_ST_shift.png":
		  		VK.shift=(VK.shift==0)? 1:0;
		  		VK.render();
		  	break;
		  	case "_ST_backspace.png":
		  		if(VK.focus.value.length>0) {
		  			VKinsert("-rem-");
		  			//VK.focus.value=VK.focus.value.substr(0,VK.focus.value.length-1);
		  		}
		  		c.quickGet(VK.focus.value);  	
		  		break;	
		  	case "_ST_space.png":
		  		VKinsert(" ");
		  		
		  	break;	
		  	case "_ST_international.png":
		  		console.log("switch lang");
		  		if(VK.Keyboard[1][0][0]=="q") VK.Keyboard=VK.Kir;
			  	else VK.Keyboard=VK.US;
		  		VK.render();
		  	break;
		  	case "_ST_enter.png":
		  		c.complete(VK.focus.value);
		  	break;
		  	case "Shift":
		  		VK.shift=(VK.shift==0)? 1:0;
		  		VK.render();
		  	break;
		  	case "CLEAR":
		  		VK.focus.value="";
		  	break;
		  	case "Close":
		  		VK.close();
		  	break;
		  	case "Bksp":
		  		if(VK.focus.value.length>0) VK.focus.value=VK.focus.value.substr(0,VK.focus.value.length-1);
		  		c.quickGet(VK.focus.value);
		  	break;	
		  	case "Eng":
		  		VK.Keyboard=VK.US;
		  		VK.render();
		  	break;
		  	case "Rus":
		  		VK.Keyboard=VK.Kir;
		  		VK.render();
		  	break;	
		  	case "Enter":
		  		c.complete(VK.focus.value);		  		
		  	break;
		  	default:
		  		VK.focus.value+=str;	
		  	break;
		  }
	  }
	  if(c.inputId=="unlockpass"){
		 c.str=VK.focus.value;
		 if(Main.GL['passwordkey']==c.str){
			Main.Password=c.str;
			c.close(); 
			gA().navigate(c.pq.el);				
			if(Main.Password=="0000") Main.popUp("_FPViNeSmeniliPassRodKontrRekomendSm_</i>");
			else Main.popUp("<i>_FPParolDeistDk_</i>");
		}
	  }
  },
  set:function(o){
	  VK.pos=[o[0],o[1]];
	  VK.quickList(o[2]);
	  VK.setpos();
  },
  setpos:function(m){
	  var c=this;
	  if(VK.last[0]==4)  {
		  VK.pos[1] = VK.last2[1];
	  }
	  if(VK.pos[0]<0) VK.pos[0]=VK.Keyboard.length-1;
	  if(VK.pos[1]<0) VK.pos[1]=VK.Keyboard[VK.pos[0]].length-1;
	  if(VK.pos[0]>VK.Keyboard.length-1) {
		 VK.pos[0]=0;
	  }
	  if(VK.pos[1]>VK.Keyboard[VK.pos[0]].length-1) {
		  if(m) VK.pos[1]=VK.Keyboard[VK.pos[0]].length-1;
		  else VK.pos[1]=0;
	  }
	  for (var i in VK.Keyboard) {
		  for (var j in VK.Keyboard[i]) {
			  if(i==VK.pos[0]&&j==VK.pos[1]&&VK.qSelect==-1) {
				  $_("kb"+i+""+j).style.backgroundColor="#2478D0";
				  $_("kb"+i+""+j).style.color="orange";
			  }
			  else {
				  $_("kb"+i+""+j).style.color=f_cols[Main.GL["color"]];
				  $_("kb"+i+""+j).style.backgroundColor="#323c42";
			  }
		  }
	  }
	  VK.last2[0]=VK.last[0];
	  VK.last2[1]=VK.last[1];
	  VK.last[0]=VK.pos[0];
	  VK.last[1]=VK.pos[1];
  },
  saveQuickEnteres:function(s){
	var c=this;
	if(gA("is_private")||c.type=="password"||c.title.match(/(пароль|password)/i)) return;
	console.log("saveQuickEnteres "+s);
	if(s.match(/^http/)) var type="url";
	else if(c.presearch) type="web";
	else type="";
	var tmp=null,md=md5(gV(c.pq.el,"search_on")).substr(0,10);		
	for(var i in enteresObj){
		if(enteresObj[i]["n"]==s){
			tmp=enteresObj.splice(i,1)[0];
			tmp["s"]=md;
			enteresObj.unshift(tmp);
			break;
		}
	}
	if(tmp==null){
		tmp={"n":s,"s":md};
		if(type!="") tmp["t"]=type;
		enteresObj.unshift(tmp);
	}
	if(enteresObj.length>300) enteresObj.splice(300,1)
	Main.writeFile("enteres",JsonSerialize(enteresObj));
	
  },
  complete:function(str){	  
	  var c=this;
	  try{
		console.log("vk complete");
		$_inner("presearch","");
		if(c.qSelect==-1){
			if(c.select>=0&&$_("ch"+c.select)){
				$_("ch"+c.select).style.visibility="visible";
				if(str!="" && c.presearch) $_inner("titleid"+c.select,str);
			}
			c.saveQuickEnteres(str);
			if(c.pq.oncomplete){
				 try{
					 if(c.pq.oncomplete(c)) c.close();
				 }
				 catch(e){
					 console.log(e);
					 Main.popUp("Err oncomplete: "+e.message);
					 c.close();
				 }
			}
			else{
				Main.searchStr=str;	
				gA().navigate(c.pq.el,null,null,{"text":str});
			}
		}
		else{
			var q=c.quicks[c.qSelect];
			c.qSelect=-1;
			if(gV(q,"type")=="se") c.complete(str);			
			else if(gV(q,"xml_url")!=""){
				c.close();
				OpenUrl({"title":q["q"],"playlist_url":q["xml_url"],"logo_30x30":gV(q,"img")});		
			}
			else{
				c.pq.el["type_quicksearch"]=gV(q,"type");		
				$_(c.id).value=q["q"];	
				c.qSelect=-1;		
				if(Main.GL["keyboard"]=="system") {
					console.log("VK set focus");
					c.focus.blur();
					c.focus.focus();
				}
				else {
					if($_(c.id).value.indexOf("http")==0&&c.Keyboard[1][0][0]!="q") c.enter("Eng");	
					VK.pos[0]=2;VK.pos[1]=13;VK.setpos();
				}
				if(c.presearch) c.quickGet(VK.focus.value);
				c.quickList();				
			}
		}
	  }
	  catch(e){
		  console.log(e);
		  Main.popUp("Err complete: "+e.message);
	  }
	},
  close:function(m){
	console.log("close VK");
	console.trace();
	$_("vk").style.display="none";
	$_("player").style.display="none";
	$_inner("vk","");
	$_("main").style.display="block";
	handler="menu";
	if(m==null){
		gA().loadPage=null;
		if(getSelect()>=0&&$_("ch"+getSelect())!=null) {
			$_("ch"+getSelect()).style.visibility="visible";
		}	
		if(VK.focus.value!="") oInset[insetActive].curCh()["value"]=VK.focus.value;
	}
 }
 
 };

